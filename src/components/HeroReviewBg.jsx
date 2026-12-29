import { useEffect, useMemo, useRef, useState } from "react";
import { Star } from "lucide-react";
import { useSettings } from "../context/SettingsContext";
import {
  getReviewMedia,
  getReviewPreviewUrl,
  getReviewThumbnail,
} from "../lib/review-media";
import { safeHttps } from "../lib/trust";
import { useOffscreenPause } from "../lib/useOffscreenPause";
import {
  capturePosterFromVideo,
  markActiveVideoUrl,
  requestVideoPoster,
  useVideoPoster,
} from "../lib/video-poster";

const ORBIT_SLOTS = 10;
const MAX_ACTIVE_VIDEOS_DESKTOP = 2;
const MAX_ACTIVE_VIDEOS_MOBILE = 1;
// Full cycle duration (ms) for cards gliding continuously along the curved ribbon
const CYCLE_DURATION_MS = 38000;

function safePlayBackgroundVideo(el) {
  if (!el) return;
  try {
    el.defaultMuted = true;
    el.muted = true;
    el.playsInline = true;
    el.setAttribute?.("muted", "");
    el.setAttribute?.("playsinline", "");
    el.setAttribute?.("webkit-playsinline", "");
    const attempt = el.play?.();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => {});
    }
  } catch {
    // ignore non-media environments
  }
}

/**
 * Computes concave panoramic 3D cylinder transform for a slot.
 * p ∈ [-1, 1] maps across the full viewport width:
 *   -1 = far-left (large, tilted inward toward center)
 *    0 = center behind headline (smallest, deepest, softer opacity)
 *   +1 = far-right (large, tilted inward toward center)
 */
function computeRibbonPose(slotIndex, phase, isMobile = false) {
  // Continuous wrapped position in [-0.5, 0.5)
  const raw = (((slotIndex / ORBIT_SLOTS - phase) % 1) + 1) % 1;
  const wrapped = raw >= 0.5 ? raw - 1 : raw;

  // Map visible arc span to u ∈ [-1.25, 1.25] so cards glide smoothly across the full viewport width
  const u = wrapped / (isMobile ? 0.28 : 0.32);
  const absU = Math.min(1.4, Math.abs(u));

  // Even horizontal spacing across the viewport width with clean breathing room
  const xVw = u * (isMobile ? 54 + absU * 8 : 48 + absU * 5);

  // Vertically centered cleanly in the dedicated hero ribbon stage
  const yPx = 0;

  // Concave perspective scale: clear & sharp in center, taller and bolder toward left/right edges
  const curve = Math.min(1.4, u * u);
  const scale = isMobile ? 0.62 + curve * 0.36 : 0.64 + curve * 0.42;

  // Inward 3D yaw angle: left cards use +rotateY, right cards use -rotateY
  // so outer vertical edges stand taller than inner edges (concave strip look)
  const clampedU = Math.max(-1.25, Math.min(1.25, u));
  const rotateY = -clampedU * (isMobile ? 28 : 34);

  // Depth push along Z-axis (gentle curve so center videos stay bright & sharp)
  const translateZ = (isMobile ? -110 : -140) + curve * (isMobile ? 120 : 190);

  // High clarity across the entire ribbon since no headline text sits on top of the videos
  const baseCenterOpacity = isMobile ? 0.8 : 0.84;
  let opacity = baseCenterOpacity + Math.min(1, absU) * (isMobile ? 0.2 : 0.16);
  if (absU > 1.18) {
    opacity *= Math.max(0, 1 - (absU - 1.18) / 0.22);
  }

  // Paint outer cards above center cards when overlapping during wrap
  const zIndex = Math.round(10 + absU * 20);

  return {
    transform: `translate(-50%, -50%) translate3d(${xVw.toFixed(2)}vw, ${yPx}px, ${translateZ.toFixed(1)}px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
    opacity: opacity.toFixed(3),
    zIndex,
  };
}

function OrbitVideoCard({ entry, shouldPlayVideo, isPrimary, saveData }) {
  const { item, media, thumb } = entry;
  const [thumbFailed, setThumbFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const retryTimerRef = useRef(0);
  const videoRef = useRef(null);
  const displayName = item.name?.trim() || "IndiFunded Trader";
  const subLabel = item.rewards || item.label || item.role || "Verified trader";
  const initial = displayName.slice(0, 1).toUpperCase();
  const isDirectVideo = media.kind === "video";
  const basePreviewUrl = isDirectVideo ? getReviewPreviewUrl(media) : "";
  const previewUrl =
    retryCount > 0 && basePreviewUrl
      ? `${basePreviewUrl}${basePreviewUrl.includes("?") ? "&" : "?"}vr=${retryCount}`
      : basePreviewUrl;
  const canRenderVideo = isDirectVideo && shouldPlayVideo && !videoFailed;
  const resolvedThumb = useVideoPoster(
    isDirectVideo ? media.url : "",
    thumb && !thumbFailed ? thumb : "",
    !saveData,
  );

  useEffect(() => {
    setVideoFailed(false);
    setRetryCount(0);
  }, [media.url]);

  useEffect(() => {
    if (!isDirectVideo || !canRenderVideo) return undefined;
    markActiveVideoUrl(media.url, true);
    return () => markActiveVideoUrl(media.url, false);
  }, [isDirectVideo, canRenderVideo, media.url]);

  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = 0;
      }
    };
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (canRenderVideo) {
      safePlayBackgroundVideo(el);
    } else {
      try {
        el.pause?.();
      } catch {
        // ignore non-media environments
      }
    }
  }, [canRenderVideo, previewUrl]);

  const handleVideoReady = (e) => {
    const el = e.currentTarget;
    safePlayBackgroundVideo(el);
    if (isDirectVideo && !thumb) {
      capturePosterFromVideo(media.url, el);
    }
  };

  const handleVideoError = () => {
    if (retryCount < 2 && typeof window !== "undefined") {
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      const delay = retryCount === 0 ? 800 : 2200;
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = 0;
        setRetryCount((c) => c + 1);
      }, delay);
      return;
    }
    setVideoFailed(true);
    if (isDirectVideo && !resolvedThumb) {
      requestVideoPoster(media.url, 500);
    }
  };

  return (
    <div className="hero-orbit-card is-video">
      {canRenderVideo ? (
        <video
          ref={videoRef}
          src={previewUrl}
          poster={resolvedThumb || undefined}
          autoPlay
          muted
          loop
          playsInline
          preload={isPrimary ? "auto" : "metadata"}
          fetchPriority={isPrimary ? "high" : "low"}
          tabIndex={-1}
          disableRemotePlayback
          suppressHydrationWarning
          onLoadedMetadata={(e) => safePlayBackgroundVideo(e.currentTarget)}
          onLoadedData={handleVideoReady}
          onCanPlay={handleVideoReady}
          onPlaying={handleVideoReady}
          onError={handleVideoError}
        />
      ) : resolvedThumb ? (
        <img
          src={resolvedThumb}
          alt=""
          loading={isPrimary ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={isPrimary ? "high" : "low"}
          referrerPolicy="no-referrer"
          onError={() => setThumbFailed(true)}
        />
      ) : (
        <span className="hero-orbit-placeholder">
          <span className="hero-orbit-initial">{initial}</span>
        </span>
      )}
      <span className="hero-orbit-card-meta">
        <strong>{displayName}</strong>
        <span>{subLabel}</span>
      </span>
    </div>
  );
}

function OrbitPhotoCard({ entry, isPrimary }) {
  const { item, src } = entry;
  const [failed, setFailed] = useState(false);
  const title = item.title?.trim() || "IndiFunded Moment";
  const subLabel = item.category || item.date || "Gallery";
  const initial = title.slice(0, 1).toUpperCase();

  return (
    <div className="hero-orbit-card is-video">
      {!failed && src ? (
        <img
          src={src}
          alt=""
          loading={isPrimary ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={isPrimary ? "high" : "low"}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="hero-orbit-placeholder">
          <span className="hero-orbit-initial">{initial}</span>
        </span>
      )}
      <span className="hero-orbit-card-meta">
        <strong>{title}</strong>
        <span>{subLabel}</span>
      </span>
    </div>
  );
}

function OrbitQuoteCard({ entry }) {
  const { item } = entry;
  const displayName = item.a?.trim() || "IndiFunded Trader";
  const role = item.r?.trim() || "Funded Trader";
  const quote = item.q?.trim() || "";
  const initial = displayName.slice(0, 1).toUpperCase();

  return (
    <div className="hero-orbit-card is-quote">
      <div className="hero-orbit-stars">
        {Array.from({ length: 5 }, (_, idx) => (
          <Star key={idx} size={11} fill="currentColor" />
        ))}
      </div>
      <p className="hero-orbit-quote-text">“{quote}”</p>
      <div className="hero-orbit-author">
        <span className="hero-orbit-avatar">{initial}</span>
        <span className="hero-orbit-author-meta">
          <strong>{displayName}</strong>
          <span>{role}</span>
        </span>
      </div>
    </div>
  );
}

function fillOrbitSlots(entries) {
  if (!entries.length) return [];
  const filled = [];
  for (let i = 0; i < ORBIT_SLOTS; i += 1) {
    filled.push({
      ...entries[i % entries.length],
      slotIdx: i,
    });
  }
  return filled;
}

export default function HeroReviewBg() {
  const { settings } = useSettings();
  const cfg = settings.video_reviews || {};
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [saveData, setSaveData] = useState(false);
  const [videosReady, setVideosReady] = useState(false);
  const slotRefs = useRef([]);
  const lastZRef = useRef([]);
  const phaseRef = useRef(0);
  const isMobileRef = useRef(false);

  const entries = useMemo(() => {
    const combined = [];

    // Include enabled custom Gallery items controlled independently by Homepage Gallery setting
    if (
      settings.gallery?.show_on_home !== false &&
      Array.isArray(settings.gallery?.items)
    ) {
      for (const item of settings.gallery.items) {
        if (
          !item ||
          item.enabled === false ||
          item.show_on_home === false ||
          !item.url
        ) {
          continue;
        }
        const rawUrl = String(item.url || "").trim();
        const isLocal = /^\/(?!\/)/.test(rawUrl);
        if (item.kind === "photo") {
          const safeSrc = isLocal ? rawUrl : safeHttps(rawUrl);
          if (!safeSrc) continue;
          combined.push({
            kind: "photo",
            item,
            src: safeSrc,
          });
          continue;
        }
        const media = getReviewMedia(rawUrl);
        if (!media) continue;
        const rawPoster = String(item.poster || "").trim();
        const safePoster = /^\/(?!\/)/.test(rawPoster)
          ? rawPoster
          : safeHttps(rawPoster);
        combined.push({
          kind: "video",
          item: {
            ...item,
            name: item.name || item.title || "IndiFunded Highlight",
            rewards: item.rewards || item.category || item.date || "Gallery",
          },
          media,
          thumb: safePoster || getReviewThumbnail(media, item.poster),
        });
      }
    }

    if (cfg.enabled !== false) {
      const items = Array.isArray(cfg.items) ? cfg.items : [];
      for (const item of items) {
        if (!item || item.enabled === false) continue;
        const media = getReviewMedia(item.url || "");
        if (!media) continue;
        combined.push({
          kind: "video",
          item,
          media,
          thumb: getReviewThumbnail(media, item.poster),
        });
      }
    }

    // Include configured written trader reviews so the curved 3D ribbon is always rich
    if (cfg.enabled !== false && combined.length < 4) {
      const testimonials = Array.isArray(settings.testimonials)
        ? settings.testimonials
        : [];
      for (const item of testimonials) {
        if (!item || !item.q) continue;
        combined.push({
          kind: "quote",
          item,
        });
      }
    }

    return combined;
  }, [
    cfg.enabled,
    cfg.items,
    settings.gallery?.show_on_home,
    settings.gallery?.items,
    settings.testimonials,
  ]);

  const hasEntries = entries.length > 0;
  const [bgRef, paused] = useOffscreenPause("0px", false, hasEntries);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const motionMq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const mobileMq = window.matchMedia?.("(max-width: 768px)");

    const syncMotion = () => setReducedMotion(Boolean(motionMq?.matches));
    const syncMobile = () => {
      const mobile = Boolean(mobileMq?.matches);
      isMobileRef.current = mobile;
      setIsMobile(mobile);
    };
    const syncConnection = () => {
      const conn = navigator?.connection;
      setSaveData(Boolean(conn?.saveData));
    };

    syncMotion();
    syncMobile();
    syncConnection();

    motionMq?.addEventListener?.("change", syncMotion);
    mobileMq?.addEventListener?.("change", syncMobile);
    navigator?.connection?.addEventListener?.("change", syncConnection);
    return () => {
      motionMq?.removeEventListener?.("change", syncMotion);
      mobileMq?.removeEventListener?.("change", syncMobile);
      navigator?.connection?.removeEventListener?.("change", syncConnection);
    };
  }, []);

  // Start primary hero video promptly right after the first frame paints (no 3–4s idle lag, zero SSR storm)
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;
    let timerId = 0;
    const activate = () => {
      if (cancelled) return;
      cancelled = true;
      setVideosReady(true);
    };
    if (typeof window.requestAnimationFrame === "function") {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(activate);
      });
    }
    timerId = window.setTimeout(activate, 150);
    return () => {
      cancelled = true;
      if (raf1 && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(raf1);
      }
      if (raf2 && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(raf2);
      }
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  // Smooth continuous concave cylinder carousel animation (waits for idle paint, pauses rAF off-screen & during active scroll)
  useEffect(() => {
    if (
      !hasEntries ||
      !videosReady ||
      paused ||
      reducedMotion ||
      typeof window === "undefined"
    ) {
      return undefined;
    }
    let rafId = 0;
    let lastTime = performance.now();
    let lastPaintTime = lastTime;
    let isScrolling = false;
    let scrollTimer = 0;

    const frame = (now) => {
      rafId = 0;
      if (isScrolling) return;
      const mobile = isMobileRef.current;
      // Cap mobile ribbon updates to ~30fps so GPU stays cool and scroll stays buttery
      if (mobile && now - lastPaintTime < 32) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }
      lastPaintTime = now;
      const dt = Math.min(100, now - lastTime);
      lastTime = now;
      phaseRef.current = (phaseRef.current + dt / CYCLE_DURATION_MS) % 1;

      for (let i = 0; i < ORBIT_SLOTS; i += 1) {
        const el = slotRefs.current[i];
        if (!el) continue;
        const pose = computeRibbonPose(i, phaseRef.current, mobile);
        el.style.transform = pose.transform;
        el.style.opacity = pose.opacity;
        if (lastZRef.current[i] !== pose.zIndex) {
          lastZRef.current[i] = pose.zIndex;
          el.style.zIndex = String(pose.zIndex);
        }
      }
      rafId = window.requestAnimationFrame(frame);
    };

    const onScroll = () => {
      isScrolling = true;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (scrollTimer) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        isScrolling = false;
        lastTime = performance.now();
        scrollTimer = 0;
        if (!rafId) rafId = window.requestAnimationFrame(frame);
      }, 160);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    rafId = window.requestAnimationFrame(frame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (scrollTimer) window.clearTimeout(scrollTimer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [hasEntries, videosReady, paused, reducedMotion]);

  const slots = useMemo(() => fillOrbitSlots(entries), [entries]);

  if (!hasEntries) return null;

  const canPlayVideos = videosReady && !reducedMotion && !paused && !saveData;
  const maxActiveVideos = saveData
    ? 0
    : isMobile
      ? MAX_ACTIVE_VIDEOS_MOBILE
      : MAX_ACTIVE_VIDEOS_DESKTOP;
  const activeVideoUrls = new Set();
  let firstMp4Seen = false;
  let firstThumbSeen = false;

  return (
    <div
      ref={bgRef}
      className={`hero-review-bg ${paused ? "is-bg-paused" : ""}`}
      aria-hidden="true"
    >
      <div className="hero-orbit-clip">
        {/* Subtle curved concave ribbon guide rails echoing the perspective arc */}
        <svg
          className="hero-ribbon-guides"
          viewBox="0 0 1440 520"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M-20,16 Q720,118 1460,16" />
          <path d="M-20,504 Q720,402 1460,504" />
        </svg>

        <div className="hero-orbit-stage">
          <div className="hero-orbit-ring">
            {slots.map((entry) => {
              const isVideo = entry.kind === "video";
              const isPhoto = entry.kind === "photo";
              const isDirectMp4 = isVideo && entry.media?.kind === "video";
              const videoUrl = isDirectMp4 ? entry.media.url : "";
              const allowVideo =
                canPlayVideos &&
                isDirectMp4 &&
                videoUrl &&
                !activeVideoUrls.has(videoUrl) &&
                activeVideoUrls.size < maxActiveVideos;
              if (allowVideo) {
                activeVideoUrls.add(videoUrl);
              }
              let isPrimary = false;
              if (allowVideo) {
                if (!firstMp4Seen) {
                  isPrimary = true;
                  firstMp4Seen = true;
                }
              } else if ((isVideo && entry.thumb) || isPhoto) {
                if (!firstThumbSeen) {
                  isPrimary = true;
                  firstThumbSeen = true;
                }
              }
              const pose = computeRibbonPose(
                entry.slotIdx,
                phaseRef.current,
                isMobile,
              );
              return (
                <div
                  key={entry.slotIdx}
                  ref={(el) => {
                    slotRefs.current[entry.slotIdx] = el;
                  }}
                  className="hero-orbit-slot"
                  style={{
                    transform: pose.transform,
                    opacity: pose.opacity,
                    zIndex: pose.zIndex,
                  }}
                >
                  {isVideo ? (
                    <OrbitVideoCard
                      entry={entry}
                      shouldPlayVideo={allowVideo}
                      isPrimary={isPrimary}
                      saveData={saveData}
                    />
                  ) : isPhoto ? (
                    <OrbitPhotoCard entry={entry} isPrimary={isPrimary} />
                  ) : (
                    <OrbitQuoteCard entry={entry} />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="hero-review-bg-scrim" />
    </div>
  );
}
