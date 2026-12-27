import { useState } from "react";
import { Link } from "@/lib/router-compat";
import {
  Award,
  ArrowRight,
  BadgeCheck,
  ShieldCheck,
  Sparkles,
  Trophy,
  Pause,
  Play,
} from "lucide-react";
import { Button } from "./ui/button";
import { useSettings } from "../context/SettingsContext";
import { safeHttps } from "../lib/trust";
import { useOffscreenPause } from "../lib/useOffscreenPause";
import awardTrophyImg from "@/assets/images/award_trophy_summit_1798022332908.jpg";
import galleryAwardCeremonyImg from "@/assets/images/gallery_award_ceremony_1798022361768.jpg";
import galleryTradingDeskImg from "@/assets/images/gallery_trading_desk_1798022330619.jpg";
import galleryTradersMeetupImg from "@/assets/images/gallery_traders_meetup_1798022334482.jpg";

const DEFAULT_AWARDS = [
  {
    code: "IF-AWARD-2026-01",
    title: "Emerging Indian Prop Trading Platform",
    issuer: "Fintech India Summit",
    year: "2026",
    category: "Innovation",
    description:
      "Recognized for building transparent INR-denominated NIFTY & BANK NIFTY evaluation programs tailored to Indian retail traders.",
    imageUrl: awardTrophyImg,
    icon: "trophy",
  },
  {
    code: "IF-AWARD-2026-02",
    title: "Excellence in Trader Payout Transparency",
    issuer: "Retail Markets Forum",
    year: "2026",
    category: "Trust & Verification",
    description:
      "Awarded for public Payout ID verification, masked UTR audit trails, and disciplined 24-hour settlement workflows.",
    imageUrl: galleryAwardCeremonyImg,
    icon: "shield",
  },
  {
    code: "IF-AWARD-2025-03",
    title: "Best Multi-Track Evaluation Experience",
    issuer: "Gujarat Fintech Conclave",
    year: "2025",
    category: "Platform Design",
    description:
      "Honored for bringing Classic, 1-Step, and Instant Funding tracks together with built-in intraday risk analytics.",
    imageUrl: galleryTradingDeskImg,
    icon: "sparkles",
  },
  {
    code: "IF-AWARD-2025-04",
    title: "Fastest Growing Trading Community",
    issuer: "West India Traders Meet",
    year: "2025",
    category: "Community",
    description:
      "Celebrated for disciplined trader education, bilingual Hindi & English support, and active funded-trader mentorship.",
    imageUrl: galleryTradersMeetupImg,
    icon: "award",
  },
];

const FALLBACK_IMAGES = [
  awardTrophyImg,
  galleryAwardCeremonyImg,
  galleryTradingDeskImg,
  galleryTradersMeetupImg,
];

const ICON_MAP = {
  trophy: Trophy,
  shield: ShieldCheck,
  sparkles: Sparkles,
  award: Award,
};

function resolveImage(url, idx) {
  const raw = String(url || "").trim();
  if (!raw) return FALLBACK_IMAGES[idx % FALLBACK_IMAGES.length];
  if (/^\/(?!\/)/.test(raw)) return raw;
  return safeHttps(raw) || FALLBACK_IMAGES[idx % FALLBACK_IMAGES.length];
}

/**
 * Auto-scrolling "Our Awards" marquee section.
 * Continuously scrolls horizontally (pauses on hover, off-screen, or manual pause).
 * Reuses admin-configured awards from `settings.trust.credentials` (type === "award").
 */
export default function OurAwards({ className = "" }) {
  const { settings } = useSettings();
  const [marqueeRef, offscreenPaused] = useOffscreenPause("320px 0px", true);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const galleryEnabled = settings.gallery?.enabled !== false;

  const configured = (settings.trust?.credentials || [])
    .filter((c) => c && c.enabled !== false && c.type === "award" && (c.title || c.trader_name))
    .map((c, idx) => ({
      code: c.code || `AWARD-${idx + 1}`,
      title: c.title || c.trader_name || "IndiFunded Award",
      issuer: c.issuer || c.trader_name || "IndiFunded Recognition",
      year: c.issued_date ? String(c.issued_date).slice(0, 4) : "2026",
      category: c.amount ? String(c.amount) : "Award",
      description:
        c.description ||
        "Verified recognition recorded in IndiFunded's Trust & Transparency registry.",
      imageUrl: resolveImage(c.image_url, idx),
      verifyUrl: c.code ? `/verify/${encodeURIComponent(c.code)}` : "",
      icon: ["trophy", "shield", "sparkles", "award"][idx % 4],
    }));

  const isSample = configured.length === 0;
  const awards = isSample ? DEFAULT_AWARDS : configured;

  // Repeat items so the marquee track scrolls seamlessly without gaps
  const baseTrack =
    awards.length >= 4
      ? awards
      : awards.length === 1
        ? [awards[0], awards[0], awards[0], awards[0]]
        : [...awards, ...awards];

  const isPaused = offscreenPaused || hoverPaused || userPaused;

  return (
    <section
      data-reveal="fade"
      className={`home-band relative overflow-hidden ${className}`}
      aria-labelledby="our-awards-heading"
      data-testid="our-awards-section"
    >
      <div className="container-xl">
        <div className="home-section-heading">
          <div>
            <div className="home-eyebrow inline-flex items-center gap-1.5">
              <Trophy size={13} className="text-[var(--accent-hi)]" />
              Recognition &amp; milestones
            </div>
            <h2 id="our-awards-heading" className="font-display">
              Our Awards
            </h2>
            <p>
              Honors celebrating transparent evaluation rules, INR trader payouts, and platform
              reliability across India.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setUserPaused((p) => !p)}
              aria-label={userPaused ? "Resume awards scroll" : "Pause awards scroll"}
              data-testid="our-awards-pause-toggle"
              className="inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-full border border-[var(--border-hi)] bg-[var(--surface)]/80 px-3.5 sm:px-4 text-xs font-medium text-[var(--text)] hover:border-[var(--accent-hi)] transition-colors"
            >
              {userPaused ? <Play size={13} /> : <Pause size={13} />}
              {userPaused ? "Resume" : "Pause"}
            </button>
            {galleryEnabled && (
              <Button asChild variant="outline" className="h-9 sm:h-10 text-xs sm:text-sm">
                <Link to="/gallery" data-testid="our-awards-gallery-cta">
                  View Gallery <ArrowRight />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Continuous auto-scrolling marquee */}
      <div
        ref={marqueeRef}
        className={`whp-marquee-wrap mt-2 ${isPaused ? "is-marquee-paused" : ""}`}
        onMouseEnter={() => setHoverPaused(true)}
        onMouseLeave={() => setHoverPaused(false)}
        data-testid="our-awards-marquee"
      >
        <div
          className="whp-marquee-track"
          style={{ animationDuration: `${Math.max(24, baseTrack.length * 8)}s` }}
        >
          {[0, 1].map((loopIdx) =>
            baseTrack.map((award, i) => {
              const Icon = ICON_MAP[award.icon] || Award;
              return (
                <article
                  key={`${loopIdx}-${award.code}-${i}`}
                  aria-hidden={loopIdx > 0 || undefined}
                  className="group w-[252px] sm:w-[330px] shrink-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/90 overflow-hidden flex flex-col transition-all duration-300 hover:border-[var(--accent-hi)]/70 hover:-translate-y-1"
                  data-testid={loopIdx === 0 ? `award-card-${i}` : undefined}
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#060709]">
                    <img
                      src={award.imageUrl}
                      alt={award.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#141922] via-black/25 to-transparent"
                    />
                    <span className="absolute top-2.5 left-2.5 sm:top-3 sm:left-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-hi)]/40 bg-black/82 px-2.5 py-0.5 sm:py-1 text-[10px] font-medium uppercase tracking-wider text-[var(--emerald)]">
                      <Icon size={11} /> {award.category}
                    </span>
                    <span className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 rounded-full border border-white/15 bg-black/82 px-2 sm:px-2.5 py-0.5 font-mono text-[10px] text-white tabular-nums">
                      {award.year}
                    </span>
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5 sm:gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)] truncate">
                        {award.issuer}
                      </div>
                      <h3 className="font-display text-base sm:text-lg mt-1 text-[var(--text)] leading-snug">
                        {award.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-[var(--muted)] mt-1.5 sm:mt-2 leading-relaxed line-clamp-3">
                        {award.description}
                      </p>
                    </div>

                    <div className="pt-3.5 border-t border-[var(--border)] flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 text-[var(--emerald)]">
                        <BadgeCheck size={13} /> {isSample ? "Featured" : "QR Verified"}
                      </span>
                      <Link
                        to={award.verifyUrl || (galleryEnabled ? "/gallery" : "/trust")}
                        tabIndex={loopIdx > 0 ? -1 : 0}
                        className="shrink-0 font-medium text-[var(--text)] hover:text-[var(--emerald)] inline-flex items-center gap-1 transition-colors"
                      >
                        {award.verifyUrl
                          ? "Verify"
                          : galleryEnabled
                            ? "View Status"
                            : "Trust Center"}{" "}
                        <ArrowRight size={12} />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            }),
          )}
        </div>
      </div>
    </section>
  );
}
