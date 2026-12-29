import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Youtube, Video, Volume2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";
import { useSettings } from "../context/SettingsContext";
import {
  getReviewMedia,
  getReviewPreviewUrl,
  getReviewThumbnail,
} from "../lib/review-media";
import { useOffscreenPause } from "../lib/useOffscreenPause";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  capturePosterFromVideo,
  markActiveVideoUrl,
  requestVideoPoster,
  useVideoPoster,
} from "../lib/video-poster";

const MAX_INLINE_PLAYERS_DESKTOP = 1;
const MAX_INLINE_PLAYERS_MOBILE = 1;

function safePlayMedia(el, mutedFallback = false) {
  if (!el) return;
  try {
    el.playsInline = true;
    el.setAttribute?.("playsinline", "");
    el.setAttribute?.("webkit-playsinline", "");
    if (mutedFallback) {
      el.defaultMuted = true;
      el.muted = true;
      el.setAttribute?.("muted", "");
    }
    const attempt = el.play?.();
    if (attempt && typeof attempt.catch === "function") {
      attempt.catch(() => {
        el.defaultMuted = true;
        el.muted = true;
        el.setAttribute?.("muted", "");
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

function TraderCard({ item, onOpen, decorative, shouldAutoplay, isPrimary }) {
  const media = getReviewMedia(item.url);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoElRef = useRef(null);
  const canAutoplayInline = Boolean(media && shouldAutoplay && !videoFailed);

  const previewVideoRef = useCallback(
    (el) => {
      videoElRef.current = el;
      if (el && canAutoplayInline) safePlayMedia(el, true);
    },
    [canAutoplayInline],
  );

  useEffect(() => {
    const el = videoElRef.current;
    if (!el) return;
    if (canAutoplayInline) {
      safePlayMedia(el, true);
    } else {
      try {
        el.pause?.();
      } catch {
        // ignore non-media environments
      }
    }
  }, [canAutoplayInline]);

  const thumb = media ? getReviewThumbnail(media, item.poster) : "";
  const isDirectVideo = media?.kind === "video";
  const resolvedThumb = useVideoPoster(
    isDirectVideo ? media.url : "",
    thumb && !thumbFailed ? thumb : "",
  );

  useEffect(() => {
    if (!isDirectVideo || !canAutoplayInline) return undefined;
    markActiveVideoUrl(media.url, true);
    return () => markActiveVideoUrl(media.url, false);
  }, [isDirectVideo, canAutoplayInline, media?.url]);

  if (!media) return null;
  const previewUrl = getReviewPreviewUrl(media);
  const source =
    media.kind === "youtube"
      ? "YouTube"
      : media.kind === "vimeo"
        ? "Vimeo"
        : "Video";

  const handleVideoReady = (e) => {
    safePlayMedia(e.currentTarget, true);
    if (isDirectVideo && !thumb) {
      capturePosterFromVideo(media.url, e.currentTarget);
    }
  };

  return (
    <article className="trader-card" aria-hidden={decorative || undefined}>
      <button
        type="button"
        className="trader-card-media group"
        onClick={() => onOpen(item)}
        tabIndex={decorative ? -1 : 0}
        aria-label={`Watch ${item.name || "trader"}'s story with sound`}
      >
        {canAutoplayInline ? (
          media.kind === "video" ? (
            <video
              ref={previewVideoRef}
              src={previewUrl}
              poster={resolvedThumb || undefined}
              autoPlay
              muted
              loop
              playsInline
              preload={isPrimary ? "auto" : "metadata"}
              fetchPriority={isPrimary ? "high" : "auto"}
              suppressHydrationWarning
              onLoadedMetadata={(e) => safePlayMedia(e.currentTarget, true)}
              onLoadedData={handleVideoReady}
              onCanPlay={handleVideoReady}
              onPlaying={handleVideoReady}
              onError={() => {
                setVideoFailed(true);
                if (isDirectVideo && !resolvedThumb) {
                  requestVideoPoster(media.url, 400);
                }
              }}
            />
          ) : (
            <iframe
              src={previewUrl}
              title={`${item.name || "Trader"}'s story preview`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              tabIndex={-1}
              aria-hidden="true"
            />
          )
        ) : resolvedThumb ? (
          <img
            src={resolvedThumb}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setThumbFailed(true)}
          />
        ) : (
          <span className="trader-card-fallback" aria-hidden="true">
            <Video />
          </span>
        )}
        <span className="trader-card-source">
          {media.kind === "youtube" ? (
            <Youtube size={14} />
          ) : (
            <Video size={14} />
          )}
          {source}
          {item.views ? ` • ${item.views}` : ""}
        </span>
        <span className="trader-card-sound">
          {canAutoplayInline ? <Volume2 size={13} /> : <Play size={13} />}
          {canAutoplayInline ? "Tap for sound" : "Watch story"}
        </span>
      </button>
      <div className="trader-card-body">
        <h3 className="font-display">
          {item.flag ? <span aria-hidden="true">{item.flag} </span> : null}
          {item.name || "IndiFunded trader"}
        </h3>
        <p>{item.country || item.role || "India"}</p>
        <dl>
          <div>
            <dt>Rewards earned</dt>
            <dd>{item.rewards || "—"}</dd>
          </div>
          <div>
            <dt>Trading style</dt>
            <dd>{item.style || item.label || "—"}</dd>
          </div>
        </dl>
      </div>
    </article>
  );
}

/** FTMO-style horizontal auto-scrolling trader video cards. Content comes from Admin → Site Settings → Review Videos. */
export default function OurTraders({
  showEmpty = false,
  heading = "",
  subtitle = "",
}) {
  const { settings } = useSettings();
  const cfg = settings.video_reviews || {};
  const videosVisible =
    cfg.enabled !== false && settings.home_sections?.trader_videos !== false;
  const items = (cfg.items || []).filter(
    (item) => item.enabled !== false && getReviewMedia(item.url || ""),
  );
  const [active, setActive] = useState(null);
  const isMobileView = useIsMobile(769);
  const maxInlinePlayers = isMobileView
    ? MAX_INLINE_PLAYERS_MOBILE
    : MAX_INLINE_PLAYERS_DESKTOP;
  const [marqueeRef, marqueePaused] = useOffscreenPause(
    "320px 0px",
    false,
    videosVisible && items.length > 0,
  );
  const media = active ? getReviewMedia(active.url) : null;
  const videoRefCallback = useCallback((el) => {
    safePlayMedia(el, false);
  }, []);

  if (!videosVisible) return null;
  if (!items.length && !showEmpty) return null;
  const reps = Math.max(
    1,
    Math.min(2, Math.ceil(4 / Math.max(items.length, 1))),
  );
  const half = Array.from({ length: reps }, () => items).flat();
  const loop = [...half, ...half];
  const inlineAutoplay = !marqueePaused && !active;

  return (
    <section className="home-band our-traders-band" data-testid="our-traders">
      <div className="container-xl">
        <div className="home-section-heading">
          <div>
            <div className="home-eyebrow">Our traders</div>
            <h2 className="font-display">
              {heading || "Real traders. Real stories."}
            </h2>
            <p>
              {subtitle ||
                "Hear directly from IndiFunded traders about their journey, style and rewards."}
            </p>
          </div>
        </div>
      </div>
      {items.length ? (
        <div
          ref={marqueeRef}
          className={`trader-marquee-wrap ${marqueePaused || active ? "is-marquee-paused" : ""}`}
        >
          <div
            className="trader-marquee"
            style={{ animationDuration: `${Math.max(28, half.length * 7)}s` }}
          >
            {loop.map((item, i) => {
              const decorative = i >= items.length;
              return (
                <TraderCard
                  key={i}
                  item={item}
                  onOpen={setActive}
                  decorative={decorative}
                  isPrimary={i === 0}
                  shouldAutoplay={
                    inlineAutoplay && !decorative && i < maxInlinePlayers
                  }
                />
              );
            })}
          </div>
        </div>
      ) : (
        <div className="container-xl">
          <div className="card-panel p-10 text-center text-[var(--muted)]">
            Trader video stories are coming soon.
          </div>
        </div>
      )}
      <Dialog
        open={!!active}
        onOpenChange={(v) => {
          if (!v) setActive(null);
        }}
      >
        <DialogContent className="max-w-4xl">
          <DialogTitle>{active?.name || "Trader"}'s story</DialogTitle>
          <DialogDescription>
            {[active?.country, active?.style].filter(Boolean).join(" · ") ||
              "IndiFunded trading journey"}
          </DialogDescription>
          {media &&
            (media.kind === "video" ? (
              <video
                ref={videoRefCallback}
                className="review-player"
                src={media.url}
                controls
                autoPlay
                loop
                playsInline
                preload="auto"
                onCanPlay={(e) => safePlayMedia(e.currentTarget, false)}
              />
            ) : (
              <iframe
                className="review-player"
                src={media.url}
                title={`${active?.name || "Trader"} video`}
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            ))}
        </DialogContent>
      </Dialog>
    </section>
  );
}
