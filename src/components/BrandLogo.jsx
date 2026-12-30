import { useSettings } from "../context/SettingsContext";

/**
 * Horizontal wordmark logo used in Header, Footer and Admin.
 * - Combines the "F" glyph mark (public/logo.jpg) with a two-tone
 *   "Indi / Funded" wordmark for a polished brand feel.
 *
 * Props:
 *   size?:    "sm" | "md" | "lg"  (default "md")
 *   variant?: "light" | "muted"  (default "light")  — controls the "Indi" tint
 *   showTagline?: boolean               — small caps tagline below wordmark
 */
export default function BrandLogo({
  size = "md",
  variant = "light",
  showTagline = false,
  showText = true,
  className = "",
}) {
  const { settings } = useSettings();
  const b = settings.brand || {};
  const rawSrc = b.logo_url || "/logo.png";
  const src =
    rawSrc === "/logo.jpg" || rawSrc.endsWith("/logo.jpg")
      ? "/logo.png"
      : rawSrc;
  const name = b.name || "IndiFunded";

  // Split brand name into two tone halves. Fallback safely if the
  // configured name isn't "IndiFunded" (or similar).
  const lower = name.toLowerCase();
  let first = name,
    second = "";
  if (lower.startsWith("indi")) {
    first = name.slice(0, 4);
    second = name.slice(4);
  } else if (lower.startsWith("rubi")) {
    first = name.slice(0, 4);
    second = name.slice(4);
  } else {
    // Best-effort: split at half length if we can't detect a known brand
    const mid = Math.ceil(name.length / 2);
    first = name.slice(0, mid);
    second = name.slice(mid);
  }

  const sizes = {
    sm: {
      mark: "w-6 h-6",
      px: 24,
      text: "text-base",
      tagline: "text-[9px]",
      gap: "gap-2",
    },
    md: {
      mark: "w-7 h-7 sm:w-8 sm:h-8",
      px: 32,
      text: "text-[17px] sm:text-xl",
      tagline: "text-[9px] sm:text-[10px]",
      gap: "gap-2 sm:gap-2.5",
    },
    lg: {
      mark: "w-9 h-9 sm:w-10 sm:h-10",
      px: 40,
      text: "text-2xl md:text-3xl",
      tagline: "text-[11px]",
      gap: "gap-2.5 sm:gap-3",
    },
  };
  const s = sizes[size] || sizes.md;
  const firstClass = variant === "muted" ? "text-white/90" : "text-white";

  return (
    <div
      className={`inline-flex items-center shrink-0 leading-none ${s.gap} ${className}`}
      data-testid="brand-logo"
    >
      <img
        src={src}
        alt={name}
        width={s.px}
        height={s.px}
        decoding="async"
        className={`${s.mark} block shrink-0 object-contain object-center select-none`}
      />
      {showText && (
        <div className="flex flex-col justify-center leading-none">
          <div
            className={`font-display ${s.text} font-semibold tracking-tight whitespace-nowrap leading-none`}
          >
            <span className={firstClass}>{first}</span>
            <span className="text-[var(--accent)]">{second}</span>
          </div>
          {showTagline && (
            <div
              className={`${s.tagline} font-mono uppercase tracking-[0.18em] text-[var(--muted-2)] mt-1 whitespace-nowrap`}
            >
              {b.tagline || "India's 1st Prop Trading Firm"}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
