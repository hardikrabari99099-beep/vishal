import { useEffect, useRef, useState } from "react";
import { useLocation, useRouterLoading } from "@/lib/router-compat";
import { DEFAULT_FX_CONFIG, getFxConfig, subscribeWidgetsConfig } from "@/lib/live-feed-config";
import { hasLimitedMotion } from "@/lib/limited-motion";
import {
  forceReleaseDomOverlayLocks,
  isLiveTickBusy,
  releaseOrphanedOverlayLocks,
} from "@/lib/dom-locks";

const TILT_CARD_SELECTOR = [
  "[data-tilt]",
  ".product-card",
  ".home-step",
  ".why-item",
  ".glass-card",
  ".card-panel",
  ".trust-card",
  ".review-card",
  ".trader-card",
  ".home-hero-stats > div",
].join(",");

/**
 * Determines the route transition choreography class for a given pathname,
 * cycling through fast GPU-composited transitions tailored to each view.
 */
export function getRouteTransitionClass(pathname = "/") {
  const p = String(pathname || "/").toLowerCase();
  if (p === "/") return "page-transition tx-page-load";
  if (p.startsWith("/challenges")) {
    return "page-transition tx-3d-page";
  }
  if (
    p.startsWith("/how-it-works") ||
    p.startsWith("/rules") ||
    p.startsWith("/about") ||
    p.startsWith("/faq")
  ) {
    return "page-transition tx-slide-x";
  }
  if (
    p.startsWith("/payouts") ||
    p.startsWith("/leaderboard") ||
    p.startsWith("/league") ||
    p.startsWith("/stories") ||
    p.startsWith("/our-traders")
  ) {
    return "page-transition tx-slide-y";
  }
  if (p.startsWith("/verify") || p.startsWith("/trust")) {
    return "page-transition tx-zoom";
  }
  if (
    p.startsWith("/login") ||
    p.startsWith("/forgot-password") ||
    p.startsWith("/reset-password")
  ) {
    return "page-transition tx-scale";
  }
  if (p.startsWith("/app") || p.startsWith("/admin")) {
    return "page-transition tx-crossfade";
  }
  return "page-transition tx-fade";
}

/**
 * Zero-block preloader placeholder so initial paint opens immediately at frame zero.
 */
export function PreloaderOverlay() {
  return null;
}

/**
 * Coordinates crisp desktop hover glow/tilt and instant route reset without hiding content.
 */
export function MotionOrchestrator() {
  const loc = useLocation();
  const isRoutePending = typeof useRouterLoading === "function" ? useRouterLoading() : false;
  const prevPathRef = useRef(loc.pathname);
  const [navState, setNavState] = useState("idle"); // idle | active
  const [hydrated, setHydrated] = useState(false);
  const [fxCfg, setFxCfg] = useState(() => ({ ...DEFAULT_FX_CONFIG }));

  useEffect(() => {
    setHydrated(true);
    setFxCfg(getFxConfig());
    return subscribeWidgetsConfig(({ fx }) => {
      if (fx) setFxCfg(fx);
    });
  }, []);

  // Sync FX flags to root element for CSS kinetic motion layers (desktop only to avoid mobile startup style recalc)
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const isCoarseOrMobile =
      window.matchMedia?.("(max-width: 900px)")?.matches ||
      window.matchMedia?.("(pointer: coarse)")?.matches;
    const root = document.documentElement;
    if (isCoarseOrMobile) {
      root.classList.remove("fx-cursor-glow", "fx-tilt-3d", "fx-kinetic");
      return;
    }
    root.classList.toggle("fx-cursor-glow", Boolean(fxCfg.cursor_glow));
    root.classList.toggle("fx-tilt-3d", Boolean(fxCfg.tilt_3d));
    root.classList.toggle("fx-kinetic", Boolean(fxCfg.kinetic_motion));
  }, [fxCfg.cursor_glow, fxCfg.tilt_3d, fxCfg.kinetic_motion]);

  // Ensure reveal-ready never hides content; only scan DOM if reveal-ready was actually set
  useEffect(() => {
    if (typeof document === "undefined" || isRoutePending) return undefined;
    const rootEl = document.documentElement;
    if (!rootEl.classList.contains("reveal-ready")) return undefined;
    rootEl.classList.remove("reveal-ready");
    const isReactHydrated = (el) => {
      if (!(el instanceof Element)) return false;
      const keys = Object.keys(el);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k.startsWith("__reactFiber$") || k.startsWith("__reactProps$")) {
          return true;
        }
      }
      return false;
    };
    const markHydratedVisible = (root = document) => {
      if (
        root instanceof Element &&
        (root.hasAttribute("data-reveal") || root.hasAttribute("data-stagger")) &&
        isReactHydrated(root)
      ) {
        root.classList.add("is-visible");
      }
      root
        .querySelectorAll?.("[data-reveal]:not(.is-visible), [data-stagger]:not(.is-visible)")
        .forEach((el) => {
          if (isReactHydrated(el)) {
            el.classList.add("is-visible");
          }
        });
    };
    const timer = setTimeout(() => {
      markHydratedVisible(document);
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [loc.pathname, isRoutePending]);

  // Recover any orphaned Radix/drawer scroll or pointer locks on browser back/forward
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = () => {
      forceReleaseDomOverlayLocks();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Fast route transition bar, instant scroll reset, and deterministic lock cleanup
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (prevPathRef.current === loc.pathname) return;
    prevPathRef.current = loc.pathname;

    // Immediately clear any lingering body pointer-events / scroll lock from the departing route
    forceReleaseDomOverlayLocks();
    const lockSweepTimer = setTimeout(() => {
      releaseOrphanedOverlayLocks();
    }, 60);

    setNavState("active");
    if (!loc.hash) {
      try {
        window.scrollTo(0, 0);
      } catch {
        // ignore in non-browser tests
      }
    }
    const timer = setTimeout(() => setNavState("idle"), 140);
    return () => {
      clearTimeout(timer);
      clearTimeout(lockSweepTimer);
    };
  }, [loc.pathname, loc.hash]);

  // Desktop delegated rAF cursor glow + 3D tilt controller (skips touch/mobile, live ticks, active scroll, charts & terminal)
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (!fxCfg.cursor_glow && !fxCfg.tilt_3d) return;
    if (hasLimitedMotion()) return;
    if (
      window.matchMedia &&
      (window.matchMedia("(max-width: 900px)").matches ||
        window.matchMedia("(pointer: coarse)").matches)
    ) {
      return;
    }

    let raf = 0;
    let activeCard = null;
    let lastClientX = -9999;
    let lastClientY = -9999;
    let lastEventTarget = null;
    let isScrolling = false;
    let scrollCooldown = null;

    const clearCardTilt = (card) => {
      if (!card) return;
      card.classList.remove("is-tilting");
      card.style.removeProperty("--rx");
      card.style.removeProperty("--ry");
    };

    const onScroll = () => {
      isScrolling = true;
      if (activeCard) {
        clearCardTilt(activeCard);
        activeCard = null;
      }
      if (scrollCooldown) clearTimeout(scrollCooldown);
      scrollCooldown = setTimeout(() => {
        isScrolling = false;
        scrollCooldown = null;
      }, 150);
    };

    const applyPointerFrame = () => {
      raf = 0;
      if (isScrolling) {
        if (activeCard) {
          clearCardTilt(activeCard);
          activeCard = null;
        }
        return;
      }
      if (fxCfg.cursor_glow) {
        document.documentElement.style.setProperty("--cursor-x", `${lastClientX}px`);
        document.documentElement.style.setProperty("--cursor-y", `${lastClientY}px`);
      }

      if (!fxCfg.tilt_3d || isLiveTickBusy(240)) {
        if (activeCard) {
          clearCardTilt(activeCard);
          activeCard = null;
        }
        return;
      }

      const target =
        lastEventTarget && typeof lastEventTarget.closest === "function"
          ? lastEventTarget
          : document.elementFromPoint(lastClientX, lastClientY);
      if (
        !target ||
        target.closest(
          "input, textarea, select, [data-testid='tradingview-chart'], .trading-terminal-root, .term-shell",
        )
      ) {
        clearCardTilt(activeCard);
        activeCard = null;
        return;
      }

      const card = target.closest(TILT_CARD_SELECTOR);
      if (activeCard && activeCard !== card) {
        clearCardTilt(activeCard);
      }
      activeCard = card;
      if (!card) return;

      const rect = card.getBoundingClientRect();
      if (rect.width < 24 || rect.height < 24) return;
      const px = Math.max(0, Math.min(1, (lastClientX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (lastClientY - rect.top) / rect.height));
      const rx = (0.5 - py) * 6.5;
      const ry = (px - 0.5) * 7.5;
      card.classList.add("is-tilting");
      card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
      card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
      card.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
      card.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
    };

    const onPointerMove = (e) => {
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      lastEventTarget = e.target || null;
      if (!raf) raf = window.requestAnimationFrame(applyPointerFrame);
    };

    const onPointerLeaveWindow = () => {
      lastEventTarget = null;
      clearCardTilt(activeCard);
      activeCard = null;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("pointerleave", onPointerLeaveWindow, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      if (scrollCooldown) clearTimeout(scrollCooldown);
      clearCardTilt(activeCard);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("pointerleave", onPointerLeaveWindow);
    };
  }, [fxCfg.cursor_glow, fxCfg.tilt_3d, loc.pathname]);

  const isBarActive = hydrated && (navState === "active" || isRoutePending);

  return (
    <>
      <div className={`route-loading-bar ${isBarActive ? "is-loading" : ""}`} aria-hidden="true" />
      {fxCfg.cursor_glow && (
        <div className="if-cursor-halo" data-testid="interactive-cursor-glow" aria-hidden="true" />
      )}
    </>
  );
}

/**
 * Wraps route view content with an appropriate Page / Route / View / 3D transition.
 */
export function PageTransitionShell({ children, className = "" }) {
  const loc = useLocation();
  const txClass = getRouteTransitionClass(loc.pathname);
  return (
    <div key={loc.pathname} className={`${txClass} ${className}`.trim()}>
      {children}
    </div>
  );
}
