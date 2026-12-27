import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Link } from "@/lib/router-compat";
import { Button } from "../components/ui/button";
import { useSettings } from "../context/SettingsContext";
import { useSEO } from "../lib/useSEO";
import { getReviewMedia, getReviewThumbnail } from "../lib/review-media";
import { safeHttps } from "../lib/trust";
import { useOffscreenPause } from "../lib/useOffscreenPause";
import { capturePosterFromVideo, useVideoPoster } from "../lib/video-poster";

function GalleryThumb({ item, className, iconSize = 20, ring = false }) {
  const isVid = item.kind !== "photo";
  const src = useVideoPoster(
    item.kind === "video" ? item.src : "",
    item.thumb || "",
  );
  if (src) {
    return (
      <img
        src={src}
        alt={item.title}
        loading="lazy"
        decoding="async"
        className={className}
      />
    );
  }
  return ring ? (
    <span className="h-full w-full rounded-full bg-gradient-to-br from-[#0e1e18] to-[#060709] border-2 border-[#060709] grid place-items-center text-[var(--emerald)]">
      {isVid ? <Film size={iconSize} /> : <ImageIcon size={iconSize} />}
    </span>
  ) : (
    <div className="h-full w-full bg-gradient-to-br from-[#0e2019] via-[#091114] to-[#060709] grid place-items-center text-[var(--emerald)]/40">
      {isVid ? <Film size={iconSize} /> : <ImageIcon size={iconSize} />}
    </div>
  );
}

const SLIDE_DURATION_MS = 4000;

function safePlay(el, muted) {
  if (!el) return;
  try {
    el.playsInline = true;
    el.muted = muted;
    el.setAttribute?.("playsinline", "");
    el.setAttribute?.("webkit-playsinline", "");
    const p = el.play?.();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        el.muted = true;
        try {
          el.play?.().catch(() => {});
        } catch {
          // ignore non-media environments
        }
      });
    }
  } catch {
    // ignore non-media environments
  }
}

/**
 * WhatsApp Status-style vertical popup viewer.
 * Videos and photos auto-play and strictly advance after max 4.0 seconds.
 */
function WhatsAppStatusPopup({ items, startIndex, onClose }) {
  const total = items.length;
  const [index, setIndex] = useState(() =>
    total > 0 ? Math.max(0, Math.min(startIndex, total - 1)) : 0,
  );
  const [manualPaused, setManualPaused] = useState(false);
  const [holdPaused, setHoldPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [buffering, setBuffering] = useState(false);
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== "undefined" && document.hidden,
  );

  const elapsedRef = useRef(0);
  const lastTickRef = useRef(null);
  const videoRef = useRef(null);
  const retryTimerRef = useRef(0);

  const safeIndex = total > 0 ? Math.min(index, total - 1) : 0;
  const current = items[safeIndex];
  const paused = manualPaused || holdPaused;

  useEffect(() => {
    if (total === 0) onClose();
  }, [total, onClose]);

  const resetSlideState = useCallback(() => {
    if (retryTimerRef.current) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = 0;
    }
    elapsedRef.current = 0;
    lastTickRef.current = null;
    setProgress(0);
    setMediaError(false);
    setRetryCount(0);
    setBuffering(false);
    setHoldPaused(false);
  }, []);

  const goNext = useCallback(() => {
    if (total <= 0) return;
    resetSlideState();
    setIndex((prev) => (prev + 1) % total);
  }, [total, resetSlideState]);

  const goPrev = useCallback(() => {
    if (total <= 0) return;
    resetSlideState();
    setIndex((prev) => (prev - 1 + total) % total);
  }, [total, resetSlideState]);

  const jumpTo = useCallback(
    (target) => {
      if (total <= 0) return;
      resetSlideState();
      setIndex(Math.max(0, Math.min(target, total - 1)));
    },
    [total, resetSlideState],
  );

  // Release hold-to-pause reliably even when a mobile touch cancels or drags outside
  useEffect(() => {
    if (!holdPaused || typeof window === "undefined") return undefined;
    const release = () => setHoldPaused(false);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, [holdPaused]);

  // Clean up any pending retry timer on unmount
  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = 0;
      }
    };
  }, []);

  // Lock background scroll while status popup is open & pause on hidden tab
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onVisibility = () => setTabHidden(Boolean(document.hidden));
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") goNext();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === " ") {
        e.preventDefault();
        setManualPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goNext, goPrev, onClose]);

  const effectivelyPaused = paused || tabHidden;
  const timerPaused =
    effectivelyPaused || (current?.kind === "video" && buffering && !mediaError);

  // Strict 4-second max auto-advance loop (waits cleanly while a native video buffers its first frame)
  useEffect(() => {
    if (timerPaused || total === 0) {
      lastTickRef.current = null;
      return undefined;
    }
    let rafId = 0;
    const tick = (now) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const delta = Math.min(250, now - lastTickRef.current);
      lastTickRef.current = now;
      elapsedRef.current += delta;

      const pct = Math.min(1, elapsedRef.current / SLIDE_DURATION_MS);
      setProgress(pct);

      if (elapsedRef.current >= SLIDE_DURATION_MS) {
        goNext();
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [timerPaused, safeIndex, total, goNext]);

  // Preload next photo/poster so advancing between slides feels instantaneous
  useEffect(() => {
    if (typeof window === "undefined" || total < 2) return;
    const nextItem = items[(safeIndex + 1) % total];
    const nextImgUrl =
      nextItem?.kind === "photo" ? nextItem.src : nextItem?.thumb || nextItem?.poster;
    if (nextImgUrl) {
      const img = new Image();
      img.src = nextImgUrl;
    }
  }, [safeIndex, total, items]);

  // Reset buffering state on slide change, but never lock up if already ready or slow on mobile
  useEffect(() => {
    if (current?.kind !== "video") {
      setBuffering(false);
      return undefined;
    }
    const el = videoRef.current;
    if (el && el.readyState >= 2) {
      setBuffering(false);
      return undefined;
    }
    setBuffering(true);
    const fallback = window.setTimeout(() => {
      setBuffering(false);
    }, 3500);
    return () => window.clearTimeout(fallback);
  }, [safeIndex, current?.kind, current?.src, retryCount]);

  // Keep native video playback synchronized with pause/mute/tab visibility
  useEffect(() => {
    const el = videoRef.current;
    if (!el || current?.kind !== "video") return;
    el.muted = muted;
    if (effectivelyPaused) {
      try {
        el.pause?.();
      } catch {
        // ignore
      }
    } else {
      safePlay(el, muted);
    }
  }, [effectivelyPaused, muted, safeIndex, current?.kind]);

  if (!current) return null;

  const isVideo = current.kind === "video";
  const isEmbed = current.kind === "youtube" || current.kind === "vimeo";
  const activeVideoSrc =
    isVideo && retryCount > 0 && current.src
      ? `${current.src}${current.src.includes("?") ? "&" : "?"}vr=${retryCount}`
      : current.src;
  const secondsElapsed = Math.min(4, (progress * SLIDE_DURATION_MS) / 1000).toFixed(1);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 sm:bg-black/92 p-0 sm:p-5 sm:backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Status viewer: ${current.title}`}
      data-testid="gallery-popup-viewer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Desktop previous button outside status frame */}
      {total > 1 && (
        <button
          type="button"
          onClick={goPrev}
          aria-label="Previous status"
          data-testid="gallery-prev-btn"
          className="hidden sm:inline-flex mr-4 h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:border-[var(--emerald)] hover:bg-black/80 transition-colors"
        >
          <ChevronLeft size={22} />
        </button>
      )}

      {/* Vertical WhatsApp Status Frame (fullscreen on mobile, 9:16 card on desktop) */}
      <div className="relative w-full sm:max-w-[430px] h-[100dvh] sm:h-[90vh] sm:max-h-[820px] rounded-none sm:rounded-3xl border-0 sm:border sm:border-white/15 bg-[#060709] shadow-2xl overflow-hidden flex flex-col">
        {/* Top segmented progress bars + WhatsApp-style header */}
        <div
          className="absolute top-0 inset-x-0 z-30 px-3.5 pb-6 bg-gradient-to-b from-black/85 via-black/45 to-transparent"
          style={{ paddingTop: "max(0.85rem, env(safe-area-inset-top))" }}
        >
          <div className="flex items-center gap-1" aria-hidden="true">
            {items.map((item, i) => {
              const fill = i < safeIndex ? 100 : i === safeIndex ? progress * 100 : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpTo(i)}
                  className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden hover:bg-white/40 transition-colors"
                  aria-label={`Jump to status ${i + 1}`}
                >
                  <div
                    className="h-full bg-[var(--emerald)] transition-[width] duration-75 ease-linear"
                    style={{ width: `${fill}%` }}
                  />
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 shrink-0 rounded-full p-[2px] bg-gradient-to-tr from-[var(--accent)] via-[var(--emerald)] to-emerald-200 overflow-hidden">
                <GalleryThumb
                  item={current}
                  iconSize={14}
                  ring
                  className="h-full w-full rounded-full object-cover border border-black"
                />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate leading-tight">
                  {current.category}
                </div>
                <div
                  className="text-[11px] font-mono text-white/75 tabular-nums flex items-center gap-1.5"
                  data-testid="gallery-timer-readout"
                >
                  <span>
                    {safeIndex + 1}/{total}
                  </span>
                  <span>·</span>
                  <span>{secondsElapsed}s / 4.0s</span>
                  {paused && <span className="text-[var(--emerald)]">· Paused</span>}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isVideo && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? "Unmute video" : "Mute video"}
                  className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-white/20 transition-colors"
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setManualPaused((p) => !p)}
                aria-label={manualPaused ? "Resume status" : "Pause status"}
                data-testid="gallery-pause-toggle"
                className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-white/20 transition-colors"
              >
                {manualPaused ? <Play size={15} /> : <Pause size={15} />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close status popup"
                data-testid="gallery-popup-close"
                className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-[var(--rose)]/80 transition-colors"
              >
                <X size={17} />
              </button>
            </div>
          </div>
        </div>

        {/* Full-bleed Status Media Stage */}
        <div
          className="relative flex-1 w-full bg-[#060709] flex items-center justify-center overflow-hidden select-none touch-manipulation"
          onPointerDown={(e) => {
            if (isEmbed || e.button > 0) return;
            if (e.target.closest?.("button, a, iframe")) return;
            setHoldPaused(true);
          }}
          onPointerUp={() => setHoldPaused(false)}
          onPointerCancel={() => setHoldPaused(false)}
          onPointerLeave={() => setHoldPaused(false)}
        >
          {/* Blurred ambient background (desktop only to keep mobile GPU cool & hang-free) */}
          {!isEmbed && current.thumb && (
            <img
              src={current.thumb}
              alt=""
              aria-hidden="true"
              className="hidden sm:block absolute inset-0 h-full w-full object-cover scale-110 blur-2xl opacity-35 pointer-events-none"
            />
          )}

          {!mediaError ? (
            isVideo ? (
              <>
                <video
                  key={`${current.id}-${retryCount}`}
                  ref={(el) => {
                    videoRef.current = el;
                    if (!el) return;
                    if (el.readyState >= 2) setBuffering(false);
                    if (!effectivelyPaused) safePlay(el, muted);
                  }}
                  src={activeVideoSrc}
                  poster={current.poster || undefined}
                  autoPlay
                  muted={muted}
                  playsInline
                  preload="auto"
                  fetchPriority="high"
                  onWaiting={() => setBuffering(true)}
                  onLoadedData={(e) => {
                    setBuffering(false);
                    if (!current.poster) {
                      capturePosterFromVideo(current.src, e.currentTarget);
                    }
                  }}
                  onCanPlay={(e) => {
                    setBuffering(false);
                    if (!current.poster) {
                      capturePosterFromVideo(current.src, e.currentTarget);
                    }
                  }}
                  onCanPlayThrough={() => setBuffering(false)}
                  onPlaying={(e) => {
                    setBuffering(false);
                    if (!current.poster) {
                      capturePosterFromVideo(current.src, e.currentTarget);
                    }
                  }}
                  onTimeUpdate={(e) => {
                    if (e.currentTarget.currentTime > 0) setBuffering(false);
                  }}
                  onEnded={goNext}
                  onError={() => {
                    if (retryCount < 1 && typeof window !== "undefined") {
                      if (retryTimerRef.current) {
                        window.clearTimeout(retryTimerRef.current);
                      }
                      retryTimerRef.current = window.setTimeout(() => {
                        retryTimerRef.current = 0;
                        setRetryCount((c) => c + 1);
                      }, 600);
                      return;
                    }
                    setBuffering(false);
                    setMediaError(true);
                  }}
                  className="relative z-10 max-h-full w-full object-contain"
                />
                {buffering && (
                  <div
                    className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                    aria-label="Loading video"
                  >
                    <span className="h-9 w-9 rounded-full border-2 border-white/25 border-t-[var(--emerald)] animate-spin" />
                  </div>
                )}
              </>
            ) : isEmbed ? (
              <iframe
                key={current.id}
                src={current.src}
                title={current.title}
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                className="relative z-10 h-[55%] w-full border-0"
              />
            ) : (
              <img
                key={current.id}
                src={current.src}
                alt={current.title}
                onError={() => setMediaError(true)}
                className="relative z-10 max-h-full w-full object-contain select-none"
              />
            )
          ) : (
            <div className="relative z-10 text-center px-6 py-12 text-sm text-[var(--muted)]">
              <p>Status preview unavailable.</p>
              <p className="text-xs text-[var(--muted-2)] mt-1">Moving to next status…</p>
            </div>
          )}

          {/* WhatsApp-style left / right tap navigation zones */}
          {total > 1 && !isEmbed && (
            <>
              <button
                type="button"
                aria-label="Tap left for previous status"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                className="absolute left-0 top-20 bottom-36 z-20 w-[28%] cursor-pointer focus:outline-none"
              />
              <button
                type="button"
                aria-label="Tap right for next status"
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                className="absolute right-0 top-20 bottom-36 z-20 w-[28%] cursor-pointer focus:outline-none"
              />
            </>
          )}
        </div>

        {/* Bottom Description Overlay (WhatsApp Status caption style) */}
        <div
          className="absolute bottom-0 inset-x-0 z-30 bg-gradient-to-t from-black via-black/90 to-transparent px-4 sm:px-5 pt-12"
          style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
          data-testid="gallery-popup-description"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[var(--emerald)]">
              {isVideo || isEmbed ? <Film size={10} /> : <ImageIcon size={10} />}
              {isVideo || isEmbed ? "Video · 4s Status" : "Photo · 4s Status"}
            </span>
            {current.date && (
              <span className="text-[11px] font-mono text-white/65">{current.date}</span>
            )}
          </div>
          <h3 className="font-display text-lg text-white leading-snug">{current.title}</h3>
          <p className="mt-1.5 text-xs sm:text-sm text-white/80 leading-relaxed">
            {current.description}
          </p>
          <div className="mt-3 text-[10px] text-white/50 text-center">
            Tap left / right edges to skip · Hold screen to pause
          </div>
        </div>
      </div>

      {/* Desktop next button outside status frame */}
      {total > 1 && (
        <button
          type="button"
          onClick={goNext}
          aria-label="Next status"
          data-testid="gallery-next-btn"
          className="hidden sm:inline-flex ml-4 h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white hover:border-[var(--emerald)] hover:bg-black/80 transition-colors"
        >
          <ChevronRight size={22} />
        </button>
      )}
    </div>
  );
}

export default function Gallery() {
  const { settings } = useSettings();
  const [filter, setFilter] = useState("all");
  const [activeIndex, setActiveIndex] = useState(null);
  const [stripHover, setStripHover] = useState(false);
  const [marqueeHover, setMarqueeHover] = useState(false);
  const [stripRef, stripOffscreen] = useOffscreenPause();
  const [railRef, railOffscreen] = useOffscreenPause();

  useSEO({
    title: "Gallery — WhatsApp-Style Status Reels, Awards & Moments | IndiFunded",
    description:
      "Browse IndiFunded's auto-scrolling Gallery. Tap any photo or video to watch it automatically inside the WhatsApp Status-style popup (4 sec each) with descriptions.",
    path: "/gallery",
  });

  const galleryEnabled = settings.gallery?.enabled !== false;

  const items = useMemo(() => {
    const result = [];

    // 0. Dedicated admin Gallery items (managed from /admin/gallery)
    const customGallery = (settings.gallery?.items || []).filter(
      (g) => g && g.enabled !== false && g.url,
    );
    customGallery.forEach((g, idx) => {
      const rawUrl = String(g.url || "").trim();
      if (!rawUrl) return;
      const isLocal = /^\/(?!\/)/.test(rawUrl);
      const rawPoster = String(g.poster || "").trim();
      const safePoster = /^\/(?!\/)/.test(rawPoster) ? rawPoster : safeHttps(rawPoster);
      if (g.kind === "photo") {
        const photoUrl = isLocal ? rawUrl : safeHttps(rawUrl);
        if (!photoUrl) return;
        result.push({
          id: `admin-photo-${g.id || idx}`,
          kind: "photo",
          src: photoUrl,
          thumb: safePoster || photoUrl,
          title: g.title || `Gallery Photo #${idx + 1}`,
          category: g.category || "Gallery",
          date: g.date || "2026",
          description:
            g.description ||
            "Photo highlight published by IndiFunded. Plays automatically in popup for max 4 seconds.",
        });
        return;
      }
      const media = getReviewMedia(rawUrl);
      if (!media) return;
      const thumb = safePoster || getReviewThumbnail(media, g.poster) || "";
      result.push({
        id: `admin-vid-${g.id || idx}`,
        kind: media.kind,
        src: media.url,
        poster: thumb || undefined,
        thumb,
        title: g.title || `Gallery Video #${idx + 1}`,
        category: g.category || "Video Status",
        date: g.date || "2026",
        description:
          g.description ||
          "Short video highlight published by IndiFunded. Plays automatically in popup for max 4 seconds.",
      });
    });

    // 1. Admin-configured review videos (validated safely via review-media.ts, deduplicated)
    const seenUrls = new Set(result.map((r) => r.src));
    const videoReviews = (settings.video_reviews?.items || []).filter(
      (v) => v && v.enabled !== false && v.url,
    );
    videoReviews.forEach((v, idx) => {
      const media = getReviewMedia(v.url);
      if (!media || seenUrls.has(media.url)) return;
      seenUrls.add(media.url);
      const thumb = getReviewThumbnail(media, v.poster) || "";
      result.push({
        id: `review-vid-${idx}`,
        kind: media.kind,
        src: media.url,
        poster: thumb || undefined,
        thumb,
        title: v.name ? `${v.name} — Trader Story` : `Trader Story #${idx + 1}`,
        category: "Video Status",
        date: v.rewards || v.style || "Verified",
        description:
          v.quote ||
          v.label ||
          v.role ||
          "Short video highlight shared by an IndiFunded trader. Plays automatically in popup for max 4 seconds.",
      });
    });

    return result;
  }, [settings.gallery?.items, settings.video_reviews?.items]);

  const filteredItems = useMemo(() => {
    if (filter === "videos") {
      return items.filter((i) => i.kind !== "photo");
    }
    if (filter === "photos") {
      return items.filter((i) => i.kind === "photo");
    }
    return items;
  }, [items, filter]);

  const loopItems = useMemo(() => {
    if (!filteredItems.length) return [];
    if (filteredItems.length >= 4) return filteredItems;
    return [...filteredItems, ...filteredItems, ...filteredItems].slice(0, 4);
  }, [filteredItems]);

  const filterTabs = [
    { id: "all", label: `All (${items.length})` },
    {
      id: "videos",
      label: `Videos (${items.filter((i) => i.kind !== "photo").length})`,
    },
    {
      id: "photos",
      label: `Photos (${items.filter((i) => i.kind === "photo").length})`,
    },
  ];

  const openStatusAt = (idx) => {
    if (!filteredItems.length) return;
    setActiveIndex(Math.max(0, idx) % filteredItems.length);
  };

  if (!galleryEnabled) {
    return (
      <div className="py-16 sm:py-24" data-testid="gallery-disabled">
        <div className="container-xl max-w-xl text-center">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-hi)] bg-[var(--surface)]/80 text-[var(--muted)] mb-5">
            <ImageIcon size={24} />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl text-[var(--text)]">
            Gallery is currently turned off
          </h1>
          <p className="text-sm sm:text-base text-[var(--muted)] mt-3 leading-relaxed">
            This page is temporarily paused by the administrator. You can still explore our
            active trading challenges and verified payout records.
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-7">
            <Button asChild className="home-primary-cta">
              <Link to="/">Back to Home</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/challenges">View Challenges</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="py-8 sm:py-12 md:py-20 overflow-hidden" data-testid="gallery-page">
      <div className="container-xl">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 sm:gap-6 mb-7 sm:mb-10">
          <div className="max-w-2xl">
            <div className="home-eyebrow inline-flex items-center gap-1.5 mb-2.5 sm:mb-3">
              <Sparkles size={13} className="text-[var(--accent-hi)]" />
              Status reels &amp; awards
            </div>
            <h1 className="font-display text-3xl sm:text-5xl text-[var(--text)] leading-tight">
              IndiFunded Gallery
            </h1>
            <p className="text-[var(--muted)] mt-2.5 sm:mt-3 text-sm sm:text-base leading-relaxed">
              Tap any status ring or moving card to open it like WhatsApp Status. Videos &amp;
              photos automatically play inside the popup for max 4 seconds before advancing to the
              next moment with description below.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 shrink-0 w-full sm:w-auto">
            <Button
              type="button"
              className="home-primary-cta w-full sm:w-auto justify-center"
              onClick={() => openStatusAt(0)}
              disabled={filteredItems.length === 0}
              data-testid="gallery-play-slideshow"
            >
              <Play size={15} /> Watch Status
            </Button>
            <Button asChild variant="outline" className="w-full sm:w-auto justify-center">
              <Link to="/trust">
                <Award size={15} /> Trust Center
              </Link>
            </Button>
          </div>
        </div>

        {/* Filter tabs */}
        <div
          className="flex flex-wrap items-center gap-2 mb-8"
          role="tablist"
          aria-label="Filter gallery"
        >
          {filterTabs.map((tab) => {
            const on = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setActiveIndex(null);
                  setFilter(tab.id);
                }}
                data-testid={`gallery-filter-${tab.id}`}
                className={`rounded-full px-4 py-1.5 text-xs sm:text-sm font-medium border transition-colors ${
                  on
                    ? "border-[var(--accent-hi)] bg-[var(--accent-soft)] text-[var(--emerald)]"
                    : "border-[var(--border)] bg-[var(--surface)]/60 text-[var(--muted)] hover:border-[var(--border-hi)] hover:text-[var(--text)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="container-xl">
          <div
            className="rounded-2xl border border-dashed border-[var(--border-hi)] bg-[var(--surface)]/50 px-6 py-16 text-center"
            data-testid="gallery-empty"
          >
            <ImageIcon size={30} className="mx-auto text-[var(--muted)] mb-3" />
            <h2 className="font-display text-xl text-[var(--text)]">
              {items.length === 0
                ? "No gallery media published yet"
                : `No ${filter === "videos" ? "videos" : "photos"} available yet`}
            </h2>
            <p className="text-sm text-[var(--muted)] mt-2 max-w-md mx-auto">
              {items.length === 0
                ? "Photos and status videos uploaded from the Admin Gallery manager will appear here automatically."
                : "Try switching to another filter tab to browse available gallery items."}
            </p>
            {items.length > 0 && filter !== "all" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-5"
                onClick={() => setFilter("all")}
              >
                Show All ({items.length})
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Auto-scrolling WhatsApp Status Ring Strip */}
          <div
            ref={stripRef}
            className={`whp-marquee-wrap mb-10 ${stripOffscreen || stripHover || activeIndex !== null ? "is-marquee-paused" : ""}`}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setStripHover(true);
            }}
            onPointerLeave={() => setStripHover(false)}
            data-testid="gallery-status-strip"
          >
            <div
              className="whp-marquee-track"
              style={{ animationDuration: `${Math.max(22, loopItems.length * 6)}s` }}
            >
              {[0, 1].map((copy) =>
                loopItems.map((item, i) => {
                  const isVid = item.kind !== "photo";
                  const realIdx = filteredItems.findIndex((x) => x.id === item.id);
                  return (
                    <button
                      key={`ring-${copy}-${item.id}-${i}`}
                      type="button"
                      onClick={() => openStatusAt(realIdx >= 0 ? realIdx : 0)}
                      tabIndex={copy > 0 ? -1 : 0}
                      aria-hidden={copy > 0 || undefined}
                      className="group flex flex-col items-center gap-1.5 sm:gap-2 w-[82px] sm:w-[96px] shrink-0 focus:outline-none touch-manipulation"
                    >
                      <span className="relative flex h-[68px] w-[68px] sm:h-20 sm:w-20 items-center justify-center rounded-full p-[3px] bg-gradient-to-tr from-[var(--accent)] via-[var(--emerald)] to-emerald-200 transition-transform duration-300 group-hover:scale-105">
                        <GalleryThumb
                          item={item}
                          iconSize={20}
                          ring
                          className="h-full w-full rounded-full object-cover border-2 border-[#060709]"
                        />
                        <span className="absolute bottom-0 right-0 flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full border-2 border-[#060709] bg-[var(--accent)] text-white">
                          {isVid ? <Play size={9} fill="currentColor" className="ml-0.5" /> : <ImageIcon size={9} />}
                        </span>
                      </span>
                      <span className="text-[11px] font-medium text-[var(--muted)] group-hover:text-[var(--text)] truncate w-full text-center">
                        {item.category}
                      </span>
                    </button>
                  );
                }),
              )}
            </div>
          </div>

          {/* Auto-scrolling Movable Gallery Cards Rail */}
          <div className="container-xl mb-4">
            <div className="text-xs font-mono uppercase tracking-wider text-[var(--muted-2)]">
              Tap any card to play in WhatsApp Status popup
            </div>
          </div>
          <div
            ref={railRef}
            className={`whp-marquee-wrap ${railOffscreen || marqueeHover || activeIndex !== null ? "is-marquee-paused" : ""}`}
            onPointerEnter={(e) => {
              if (e.pointerType === "mouse") setMarqueeHover(true);
            }}
            onPointerLeave={() => setMarqueeHover(false)}
            data-testid="gallery-moving-cards"
          >
            <div
              className="whp-marquee-track"
              style={{
                animationDuration: `${Math.max(28, loopItems.length * 8)}s`,
                animationDirection: "reverse",
              }}
            >
              {[0, 1].map((copy) =>
                loopItems.map((item, i) => {
                  const isVid = item.kind !== "photo";
                  const realIdx = filteredItems.findIndex((x) => x.id === item.id);
                  return (
                    <article
                      key={`card-${copy}-${item.id}-${i}`}
                      aria-hidden={copy > 0 || undefined}
                      className="group w-[228px] sm:w-[300px] shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/85 overflow-hidden flex flex-col transition-all duration-300 hover:border-[var(--accent-hi)]/70 hover:-translate-y-1"
                    >
                      <button
                        type="button"
                        onClick={() => openStatusAt(realIdx >= 0 ? realIdx : 0)}
                        tabIndex={copy > 0 ? -1 : 0}
                        data-testid={copy === 0 ? `gallery-card-${i}` : undefined}
                        className="relative aspect-[9/12] w-full overflow-hidden bg-[#060709] text-left focus-visible:outline-none"
                        aria-label={`Open ${item.title} in WhatsApp Status popup`}
                      >
                        <GalleryThumb
                          item={item}
                          iconSize={44}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/30"
                        />

                        {/* Status ring accent badge */}
                        <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full border border-[var(--emerald)]/50 bg-black/82 px-2.5 py-0.5 text-[10px] font-medium text-[var(--emerald)]">
                          {isVid ? <Film size={10} /> : <ImageIcon size={10} />}
                          {item.category}
                        </span>

                        <span className="absolute top-3 right-3 rounded-full border border-white/15 bg-black/82 px-2 py-0.5 font-mono text-[10px] text-white">
                          4s
                        </span>

                        {/* Center play button overlay (video opens straight into popup) */}
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 flex items-center justify-center"
                        >
                          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/30 bg-black/60 text-white shadow-lg transition-transform duration-300 group-hover:scale-110 group-hover:bg-[var(--accent)]">
                            {isVid ? (
                              <Play size={20} className="ml-0.5" fill="currentColor" />
                            ) : (
                              <Sparkles size={18} />
                            )}
                          </span>
                        </span>

                        <div className="absolute bottom-3 left-3.5 right-3.5">
                          <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--emerald)] mb-0.5">
                            {isVid ? "Video · Tap to play popup" : "Photo · Tap to view status"}
                          </div>
                          <h2 className="font-display text-base text-white leading-snug line-clamp-2">
                            {item.title}
                          </h2>
                          <p className="text-xs text-white/70 mt-1 line-clamp-2 leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                      </button>
                    </article>
                  );
                }),
              )}
            </div>
          </div>
        </>
      )}

      {/* WhatsApp Status Popup Viewer */}
      {activeIndex !== null && filteredItems.length > 0 && (
        <WhatsAppStatusPopup
          items={filteredItems}
          startIndex={activeIndex}
          onClose={() => setActiveIndex(null)}
        />
      )}
    </div>
  );
}
