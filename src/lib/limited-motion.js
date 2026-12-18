export function hasReducedMotion() {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
}

export function hasLimitedMotion() {
  return (
    typeof window !== "undefined" &&
    (window.innerWidth <= 900 ||
      Boolean(
        window.matchMedia?.(
          "(pointer: coarse), (prefers-reduced-motion: reduce)",
        )?.matches,
      ))
  );
}
