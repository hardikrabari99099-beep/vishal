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
const MAX_ACTIVE_VIDEOS = 6;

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

function OrbitVideoCard({ entry, shouldPlayVideo }) {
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
          preload="auto"
          fetchPriority="high"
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
          loading="eager"
          decoding="sync"
          fetchPriority="high"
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
          <Star key={idx} size={10} fill="currentColor" />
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

    // Also include configured written trader reviews so the rotating half-circle
    // arc is visible and balanced even when no video URLs are uploaded yet.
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
  const [bgRef, paused] = useOffscreenPause("200px 0px", false, hasEntries);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(Boolean(mq.matches));
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  const slots = useMemo(() => fillOrbitSlots(entries), [entries]);

  if (!hasEntries) return null;

  const canPlayVideos = !reducedMotion && !paused;
  let activeVideoCount = 0;

  return (
    <div
      ref={bgRef}
      className={`hero-review-bg ${paused ? "is-bg-paused" : ""}`}
      aria-hidden="true"
    >
      <div className="hero-orbit-clip">
        <div className="hero-orbit-guide" />
        <div className="hero-orbit-guide is-inner" />
        <div className="hero-orbit-stage">
          <div className="hero-orbit-ring">
            {slots.map((entry) => {
              const angle = (entry.slotIdx / ORBIT_SLOTS) * 360;
              const isVideo = entry.kind === "video";
              const allowVideo =
                canPlayVideos && isVideo && activeVideoCount < MAX_ACTIVE_VIDEOS;
              if (allowVideo) {
                activeVideoCount += 1;
              }
              return (
                <div
                  key={entry.slotIdx}
                  className="hero-orbit-slot"
                  style={{
                    "--orbit-angle": `${angle}deg`,
                    "--orbit-angle-neg": `${-angle}deg`,
                  }}
                >
                  <div className="hero-orbit-upright">
                    <div className="hero-orbit-counter">
                      {isVideo ? (
                        <OrbitVideoCard
                          entry={entry}
                          shouldPlayVideo={allowVideo}
                        />
                      ) : (
                        <OrbitQuoteCard entry={entry} />
                      )}
                    </div>
                  </div>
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
