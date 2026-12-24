import { useEffect, useRef, useState } from "react";

/**
 * Tracks whether a marquee / animated container is currently off-screen OR
 * the page tab is hidden so CSS infinite animations and videos pause
 * automatically to prevent CPU/GPU lag.
 */
export function useOffscreenPause(
  rootMargin = "320px 0px",
  initiallyPaused = false,
  enabled = true,
) {
  const ref = useRef(null);
  const [offscreen, setOffscreen] = useState(initiallyPaused);
  const [tabHidden, setTabHidden] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return;
    if (typeof IntersectionObserver === "undefined") {
      if (initiallyPaused) setOffscreen(false);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setOffscreen(!entry.isIntersecting);
        }
      },
      { rootMargin, threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin, initiallyPaused, enabled]);

  useEffect(() => {
    if (!enabled || typeof document === "undefined") return undefined;
    const syncVisibility = () => setTabHidden(Boolean(document.hidden));
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () =>
      document.removeEventListener("visibilitychange", syncVisibility);
  }, [enabled]);

  return [ref, offscreen || tabHidden];
}
