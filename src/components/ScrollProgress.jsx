import { useEffect, useRef } from "react";

export default function ScrollProgress() {
  const barRef = useRef(null);

  useEffect(() => {
    let raf = 0;
    let maxScroll = 0;
    let ro = null;
    let idleId = 0;
    let timerId = 0;
    const measureMax = () => {
      const h = document.documentElement;
      maxScroll = Math.max(1, h.scrollHeight - h.clientHeight);
    };
    const update = () => {
      raf = 0;
      const bar = barRef.current;
      if (!bar) return;
      if (!maxScroll) measureMax();
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      const ratio = Math.min(1, Math.max(0, y / maxScroll));
      bar.style.transform = `scaleX(${ratio})`;
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const onResize = () => {
      maxScroll = 0;
      schedule();
    };
    const attachObserver = () => {
      if (typeof ResizeObserver !== "undefined" && document.body) {
        ro = new ResizeObserver(onResize);
        ro.observe(document.body);
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      idleId = window.requestIdleCallback(attachObserver, { timeout: 1200 });
    } else {
      timerId = window.setTimeout(attachObserver, 600);
    }
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      if (idleId && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timerId) window.clearTimeout(timerId);
      ro?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <div
      className="fixed top-0 left-0 right-0 h-[2.5px] z-[60] pointer-events-none overflow-hidden"
      data-testid="scroll-progress"
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-gradient-to-r from-[var(--emerald)] via-[#6ee7b7] to-[var(--accent-hi)] shadow-[0_0_10px_rgba(16,185,129,0.55)]"
        style={{ transform: "scaleX(0)", willChange: "transform" }}
      />
    </div>
  );
}
