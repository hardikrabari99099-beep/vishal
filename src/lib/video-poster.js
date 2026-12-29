import { useEffect, useState } from "react";

const MAX_CACHE_ENTRIES = 32;
const MAX_POSTER_WIDTH = 320;
const PROBE_TIMEOUT_MS = 12000;
const MAX_PROBE_ATTEMPTS = 3;
const posterCache = new Map();
const failedState = new Map(); // url -> { attempts, retryAt }
const listeners = new Map();
const activeUrls = new Map();
const probeQueue = [];
let probing = false;
let nextProbeTimer = 0;

function isTemporarilyBlocked(url) {
  const st = failedState.get(url);
  if (!st) return false;
  if (st.attempts >= MAX_PROBE_ATTEMPTS) return true;
  return Date.now() < st.retryAt;
}

function recordProbeFailure(url) {
  const prev = failedState.get(url) || { attempts: 0, retryAt: 0 };
  const attempts = prev.attempts + 1;
  const backoffMs = attempts === 1 ? 10000 : attempts === 2 ? 25000 : 60000;
  failedState.set(url, { attempts, retryAt: Date.now() + backoffMs });
}

function isCrossOriginUrl(url) {
  if (typeof window === "undefined") return false;
  try {
    const parsed = new URL(url, window.location.href);
    return parsed.origin !== window.location.origin;
  } catch {
    return false;
  }
}

function notify(url, dataUrl) {
  const subs = listeners.get(url);
  if (!subs) return;
  for (const cb of subs) {
    try {
      cb(dataUrl);
    } catch {
      // ignore listener error
    }
  }
}

function storePoster(url, dataUrl) {
  if (!url || !dataUrl) return;
  if (posterCache.has(url)) posterCache.delete(url);
  if (posterCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = posterCache.keys().next().value;
    if (oldest !== undefined) posterCache.delete(oldest);
  }
  posterCache.set(url, dataUrl);
  failedState.delete(url);
  notify(url, dataUrl);
}

export function getCachedVideoPoster(url) {
  if (!url) return "";
  return posterCache.get(url) || "";
}

export function markActiveVideoUrl(url, isActive) {
  if (!url || typeof window === "undefined") return;
  const count = activeUrls.get(url) || 0;
  if (isActive) {
    activeUrls.set(url, count + 1);
  } else if (count <= 1) {
    activeUrls.delete(url);
    // If active playback ended without capturing a poster, let the probe queue try.
    if (!posterCache.has(url) && !isTemporarilyBlocked(url)) {
      requestVideoPoster(url, 300);
    }
  } else {
    activeUrls.set(url, count - 1);
  }
}

export function capturePosterFromVideo(url, videoEl) {
  if (!url || !videoEl || typeof document === "undefined") return "";
  const existing = posterCache.get(url);
  if (existing) return existing;
  try {
    const vw = videoEl.videoWidth || 0;
    const vh = videoEl.videoHeight || 0;
    if (!vw || !vh || videoEl.readyState < 2) return "";
    const scale = Math.min(1, MAX_POSTER_WIDTH / vw);
    const w = Math.max(1, Math.round(vw * scale));
    const h = Math.max(1, Math.round(vh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(videoEl, 0, 0, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.76);
    if (!dataUrl || dataUrl.length < 200) return "";
    storePoster(url, dataUrl);
    return dataUrl;
  } catch {
    // Cross-origin tainted video canvas — silently skip without breaking playback
    return "";
  }
}

function scheduleNextProbe(delayMs = 120) {
  if (typeof window === "undefined" || nextProbeTimer) return;
  nextProbeTimer = window.setTimeout(() => {
    nextProbeTimer = 0;
    runNextProbe();
  }, delayMs);
}

function runNextProbe() {
  if (probing || typeof document === "undefined") return;
  while (probeQueue.length > 0) {
    const url = probeQueue.shift();
    if (!url || posterCache.has(url) || isTemporarilyBlocked(url)) continue;
    // Defer duplicate fetch while an active visible <video> is decoding this URL
    if ((activeUrls.get(url) || 0) > 0) continue;

    probing = true;
    const prevAttempts = failedState.get(url)?.attempts || 0;
    const video = document.createElement("video");
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.setAttribute("muted", "");
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");
    // Request anonymous CORS on first cross-origin attempt so canvas capture can succeed
    if (isCrossOriginUrl(url) && prevAttempts === 0) {
      video.crossOrigin = "anonymous";
    }

    let done = false;
    let timer = 0;

    const cleanup = (failed = false) => {
      if (done) return;
      done = true;
      if (timer) window.clearTimeout(timer);
      video.onloadeddata = null;
      video.oncanplay = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch {
        // ignore cleanup errors
      }
      if (failed) {
        recordProbeFailure(url);
        const st = failedState.get(url);
        if (st && st.attempts < MAX_PROBE_ATTEMPTS && listeners.has(url)) {
          window.setTimeout(
            () => requestVideoPoster(url, 0),
            Math.max(1000, st.retryAt - Date.now() + 50),
          );
        }
      }
      probing = false;
      scheduleNextProbe(100);
    };

    const tryCapture = () => {
      if (done) return;
      const got = capturePosterFromVideo(url, video);
      if (got) {
        cleanup(false);
        return;
      }
      try {
        if (
          video.duration &&
          Number.isFinite(video.duration) &&
          video.currentTime < 0.05
        ) {
          video.currentTime = Math.min(
            0.2,
            Math.max(0.02, video.duration * 0.05),
          );
        }
      } catch {
        cleanup(true);
      }
    };

    video.onloadeddata = tryCapture;
    video.oncanplay = tryCapture;
    video.onseeked = () => {
      const got = capturePosterFromVideo(url, video);
      cleanup(!got);
    };
    video.onerror = () => cleanup(true);
    timer = window.setTimeout(() => cleanup(true), PROBE_TIMEOUT_MS);

    try {
      video.src = url;
      video.load();
    } catch {
      cleanup(true);
    }
    return;
  }
}

export function requestVideoPoster(url, delayMs = 350) {
  if (
    !url ||
    typeof window === "undefined" ||
    posterCache.has(url) ||
    isTemporarilyBlocked(url)
  ) {
    return;
  }
  if (!probeQueue.includes(url)) {
    probeQueue.push(url);
  }
  scheduleNextProbe(delayMs);
}

export function useVideoPoster(url, explicitPoster = "", enabled = true) {
  const [captured, setCaptured] = useState(() =>
    explicitPoster || !url ? "" : getCachedVideoPoster(url),
  );

  useEffect(() => {
    if (explicitPoster || !url) {
      setCaptured("");
      return undefined;
    }
    const existing = getCachedVideoPoster(url);
    setCaptured(existing);
    if (existing) return undefined;

    let subs = listeners.get(url);
    if (!subs) {
      subs = new Set();
      listeners.set(url, subs);
    }
    const onPoster = (dataUrl) => setCaptured(dataUrl);
    subs.add(onPoster);

    if (enabled && typeof window !== "undefined") {
      // Wait briefly so any active playing <video> captures it first without duplicate fetching
      requestVideoPoster(url, 450);
    }

    return () => {
      subs.delete(onPoster);
      if (subs.size === 0) listeners.delete(url);
    };
  }, [url, explicitPoster, enabled]);

  return explicitPoster || captured || "";
}
