import { useEffect, useMemo, useRef, useState } from "react";
import { Star } from "lucide-react";
import { useSettings } from "../context/SettingsContext";
import {
  getReviewMedia,
  getReviewPreviewUrl,
  getReviewThumbnail,
} from "../lib/review-media";
import { useOffscreenPause } from "../lib/useOffscreenPause";

const ORBIT_SLOTS = 10;
const MAX_ACTIVE_VIDEOS_DESKTOP = 4;
const MAX_ACTIVE_VIDEOS_MOBILE = 2;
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
  const raw = ((slotIndex / ORBIT_SLOTS - phase) % 1 + 1) % 1;
  const wrapped = raw >= 0.5 ? raw - 1 : raw;

  // Map visible arc span (~[-0.36, 0.36]) to u ∈ [-1.25, 1.25] so cards glide smoothly off both edges
  const u = wrapped / (isMobile ? 0.28 : 0.3);
  const absU = Math.min(1.4, Math.abs(u));

  // Horizontal spread across full viewport width (wider on mobile so center text stays clear)
  const xVw = u * (isMobile ? 52 + absU * 8 : 46 + absU * 6);

  // Subtle vertical centering so the ribbon arcs smoothly right behind "Our Funds"
  const yPx = 0;

  // Concave scale: smaller in center (behind text), tall & bold at left/right edges
  const curve = Math.min(1.4, u * u);
  const scale = isMobile ? 0.44 + curve * 0.56 : 0.5 + curve * 0.62;

  // Inward 3D yaw angle: left cards use +rotateY, right cards use -rotateY
  // so the outer vertical edge is taller than the inner edge on both sides
  const clampedU = Math.max(-1.25, Math.min(1.25, u));
  const rotateY = -clampedU * (isMobile ? 32 : 38);

  // Depth push along Z-axis (pushed back at center, pulled forward at outer edges)
  const translateZ = (isMobile ? -130 : -180) + curve * (isMobile ? 170 : 250);

  // Softer behind headline on mobile so typography stays ultra-readable
  const baseCenterOpacity = isMobile ? 0.16 : 0.36;
  let opacity = baseCenterOpacity + Math.min(1, absU) * (isMobile ? 0.68 : 0.58);
  if (absU > 1.15) {
    opacity *= Math.max(0, 1 - (absU - 1.15) / 0.25);
  }

  // Paint outer cards above center cards when overlapping during wrap
  const zIndex = Math.round(10 + absU * 20);

  return {
    transform: `translate(-50%, -50%) translate3d(${xVw.toFixed(2)}vw, ${yPx}px, ${translateZ.toFixed(1)}px) rotateY(${rotateY.toFixed(2)}deg) scale(${scale.toFixed(3)})`,
    opacity: opacity.toFixed(3),
    zIndex,
  };
}

function OrbitVideoCard({ entry, shouldPlayVideo, isPrimary }) {
  const { item, media, thumb } = entry;
  const [thumbFailed, setThumbFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef(null);
  const displayName = item.name?.trim() || "IndiFunded Trader";
  const subLabel = item.rewards || item.label || item.role || "Verified trader";
  const initial = displayName.slice(0, 1).toUpperCase();
  const canRenderVideo =
    media.kind === "video" && shouldPlayVideo && !videoFailed;
  const previewUrl = canRenderVideo ? getReviewPreviewUrl(media) : "";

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
  }, [canRenderVideo]);

  return (
    <div className="hero-orbit-card is-video">
      {canRenderVideo ? (
        <video
          ref={videoRef}
          src={previewUrl}
          poster={thumb && !thumbFailed ? thumb : undefined}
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
          onLoadedData={(e) => safePlayBackgroundVideo(e.currentTarget)}
          onCanPlay={(e) => safePlayBackgroundVideo(e.currentTarget)}
          onError={() => setVideoFailed(true)}
        />
      ) : thumb && !thumbFailed ? (
        <img
          src={thumb}
          alt=""
          loading={isPrimary ? "eager" : "lazy"}
          decoding={isPrimary ? "sync" : "async"}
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
  const slotRefs = useRef([]);
  const lastZRef = useRef([]);
  const phaseRef = useRef(0);
  const isMobileRef = useRef(false);

  const entries = useMemo(() => {
    const combined = [];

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
  }, [cfg.enabled, cfg.items, settings.testimonials]);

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

  // Smooth continuous concave cylinder carousel animation (pauses off-screen & during active scroll for zero lag)
  useEffect(() => {
    if (!hasEntries || paused || reducedMotion || typeof window === "undefined") {
      return undefined;
    }
    let rafId = 0;
    let lastTime = performance.now();
    let lastPaintTime = lastTime;
    let isScrolling = false;
    let scrollTimer = 0;

    const onScroll = () => {
      isScrolling = true;
      if (scrollTimer) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        isScrolling = false;
        lastTime = performance.now();
        scrollTimer = 0;
      }, 140);
    };

    window.addEventListener("scroll", onScroll, { passive: true });

    const frame = (now) => {
      if (isScrolling) {
        lastTime = now;
        rafId = window.requestAnimationFrame(frame);
        return;
      }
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

    rafId = window.requestAnimationFrame(frame);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (scrollTimer) window.clearTimeout(scrollTimer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [hasEntries, paused, reducedMotion]);

  const slots = useMemo(() => fillOrbitSlots(entries), [entries]);

  if (!hasEntries) return null;

  const canPlayVideos = !reducedMotion && !paused && !saveData;
  const maxActiveVideos = saveData
    ? 0
    : isMobile
      ? MAX_ACTIVE_VIDEOS_MOBILE
      : MAX_ACTIVE_VIDEOS_DESKTOP;
  let activeVideoCount = 0;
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
          <path d="M-20,65 Q720,255 1460,65" />
          <path d="M-20,455 Q720,265 1460,455" />
        </svg>

        <div className="hero-orbit-stage">
          <div className="hero-orbit-ring">
            {slots.map((entry) => {
              const isVideo = entry.kind === "video";
              const isDirectMp4 = isVideo && entry.media?.kind === "video";
              const allowVideo =
                canPlayVideos && isDirectMp4 && activeVideoCount < maxActiveVideos;
              if (allowVideo) {
                activeVideoCount += 1;
              }
              let isPrimary = false;
              if (allowVideo) {
                if (!firstMp4Seen) {
                  isPrimary = true;
                  firstMp4Seen = true;
                }
              } else if (isVideo && entry.thumb && !firstThumbSeen) {
                isPrimary = true;
                firstThumbSeen = true;
              }
              const pose = computeRibbonPose(entry.slotIdx, phaseRef.current, isMobile);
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
                    />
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
