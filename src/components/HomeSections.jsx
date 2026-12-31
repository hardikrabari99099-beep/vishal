import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@/lib/router-compat";
import { api, formatINR } from "../lib/api";
import {
  useLiveCandles,
  useLiveMarketQuotes,
  formatPrice,
} from "../lib/useLiveMarket";
import { hasLimitedMotion } from "../lib/limited-motion";
import { useOffscreenPause } from "../lib/useOffscreenPause";
import { useSettings } from "../context/SettingsContext";
import { useAuth } from "../context/AuthContext";
import { Button } from "./ui/button";
import {
  ArrowRight,
  Check,
  Target,
  Zap,
  Rocket,
  Trophy,
  Crown,
  Medal,
  LineChart,
  ShieldCheck,
  Wallet,
  Headphones,
  Scale,
  Clock3,
  Sparkles,
} from "lucide-react";

const CandleChart = lazy(() =>
  import("./CandleChart").then((module) => ({ default: module.CandleChart })),
);

/* ---------- Funding products: 2 Main Challenge Types ---------- */
export function ProductCards({ plans, href }) {
  const std = plans || [];
  const from = std.length
    ? Math.min(...std.map((p) => Number(p.challenge_fee) || Infinity))
    : null;
  const sizes = std.map((p) => Number(p.account_size)).filter(Boolean);
  const products = [
    {
      key: "indifunded-challenges",
      icon: Target,
      name: "Indian Prop Trading Challenges",
      tag: "Flagship · Track 01",
      live: true,
      line: "Classic NIFTY and BANK NIFTY option-buying evaluation with a one-time INR fee and 70% profit split.",
      to: "/challenges?program=classic",
      facts: std.length
        ? [
            `Accounts ${formatINR(Math.min(...sizes))} – ${formatINR(Math.max(...sizes))}`,
            `${std[0].profit_share}% profit split`,
            `From ${formatINR(from)} one-time fee`,
          ]
        : [
            "Structured NIFTY / equity challenge rules",
            "70% trader profit split",
            "One-time challenge fee",
          ],
    },
    {
      key: "instant-one-step",
      icon: Zap,
      name: "Instant Funding Account India & 1-Step Challenge",
      tag: "Track 02",
      live: true,
      line: "Choose Instant Funding India to skip evaluations or take a 1-Step Funded Trading Challenge instead of a multi-phase 2-Step Funded Trading Challenge.",
      to: "/challenges?program=instant_one_step",
      facts: [
        "Instant Funding Account India: Zero evaluation · 80–90% split",
        "1-Step Funded Trading Challenge: 10% target · No time limit",
        "Accounts ₹50,000 – ₹10,00,000",
      ],
    },
  ];
  return (
    <section
      data-reveal="3d"
      className="home-band"
      aria-labelledby="products-heading"
    >
      <div className="container-xl">
        <div className="home-section-heading">
          <div>
            <div className="home-eyebrow">Funding tracks</div>
            <h2 id="products-heading" className="font-display">
              Indian Prop Firm Funding Programs
            </h2>
            <p>
              Compare{" "}
              <Link to="/challenges?program=classic" className="underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--text)]">
                Indian Prop Trading Challenges
              </Link>
              ,{" "}
              <Link to="/challenges?program=instant" className="underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--text)]">
                Instant Funding
              </Link>
              , and our{" "}
              <Link to="/challenges?program=one_step" className="underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--text)]">
                1-Step Challenge
              </Link>{" "}
              — read full{" "}
              <Link to="/rules" className="underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--text)]">
                trading rules
              </Link>{" "}
              before you start.
            </p>
          </div>
        </div>
        <div className="product-grid">
          {products.map(
            ({ key, icon: Icon, name, tag, live, line, facts, to }, i) => (
              <article
                key={key}
                data-reveal="zoom"
                data-reveal-delay={String(i + 1)}
                className={`product-card tx-morph ${live ? "is-live" : ""}`}
                style={{ animationDelay: `${i * 90}ms` }}
              >
                <div className="flex items-center justify-between">
                  <span className="product-icon">
                    <Icon size={22} />
                  </span>
                  <span className={`product-tag ${live ? "is-live" : ""}`}>
                    {tag}
                  </span>
                </div>
                <h3 className="font-display">{name}</h3>
                <p>{line}</p>
                {facts.length > 0 && (
                  <ul>
                    {facts.map((f) => (
                      <li key={f}>
                        <Check size={15} />
                        {f}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-auto pt-5">
                  <Button asChild className="w-full">
                    <Link to={to || href}>
                      Explore plans <ArrowRight />
                    </Link>
                  </Button>
                </div>
              </article>
            ),
          )}
        </div>
      </div>
    </section>
  );
}

const PREVIEW_SYMBOLS = ["NIFTY", "BANKNIFTY", "SENSEX", "FINNIFTY"];

function PlatformLiveQuoteBadge({ symbol, initialQuote, marketStatus }) {
  const liveQ = initialQuote;
  const [tickDir, setTickDir] = useState("");
  const prevLtpRef = useRef(null);
  const timerRef = useRef(null);
  const isLive = marketStatus === "LIVE";

  useEffect(() => {
    prevLtpRef.current = null;
    setTickDir("");
  }, [symbol, isLive]);

  useEffect(() => {
    const nextLtp = Number(initialQuote?.ltp);
    if (!Number.isFinite(nextLtp) || nextLtp <= 0) return;
    if (
      isLive &&
      prevLtpRef.current !== null &&
      prevLtpRef.current !== nextLtp
    ) {
      setTickDir(nextLtp > prevLtpRef.current ? "up" : "down");
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setTickDir(""), 200);
    }
    prevLtpRef.current = nextLtp;
  }, [symbol, initialQuote?.ltp, isLive]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!liveQ?.ltp) return null;
  const up = (liveQ.changePct ?? 0) >= 0;
  return (
    <>
      <strong
        className={`!text-sm !tracking-normal rounded px-1 transition-colors ${
          tickDir === "up"
            ? "price-tick-up !text-[#089981]"
            : tickDir === "down"
              ? "price-tick-down !text-[#F23645]"
              : "!text-[var(--text)]"
        }`}
      >
        {formatPrice(liveQ.ltp)}
      </strong>
      <span className={up ? "text-[var(--emerald)]" : "text-[var(--rose)]"}>
        {up ? "+" : ""}
        {Number(liveQ.changePct ?? 0).toFixed(2)}%
      </span>
    </>
  );
}

/* ---------- Trading platform preview (live NSE/BSE candlestick feed) ---------- */
export function PlatformPreview() {
  const [sym, setSym] = useState("NIFTY");
  const [previewRef, paused] = useOffscreenPause("240px 0px", true);
  const microTick = useMemo(() => !paused && !hasLimitedMotion(), [paused]);
  const { settings } = useSettings();
  const { user } = useAuth();
  const er = settings.evaluation_risk || {};
  const hc = settings.home_copy || {};
  const {
    candles: liveCandles,
    quote,
    marketStatus,
    loading,
    refreshing,
    refresh: refreshPreviewCandles,
  } = useLiveCandles(sym, "5m", {
    enabled: !paused,
    pollMs: 10000,
    inPlace: true,
  });
  const { quoteMap } = useLiveMarketQuotes([sym], {
    enabled: !paused,
    pollMs: 5000,
    microTick,
  });
  const rawPreviewQuote =
    quoteMap[sym]?.source === "Cache"
      ? quote || quoteMap[sym]
      : quoteMap[sym] || quote;
  const previewQuote = rawPreviewQuote?.symbol === sym ? rawPreviewQuote : null;
  const chartPlaceholder = (
    <div className="grid h-[270px] place-items-center rounded-xl border border-[var(--border)] text-xs text-[var(--muted)]">
      Loading chart preview…
    </div>
  );

  const terminalHref = user ? "/app/terminal" : "/login?next=/app/terminal";

  const platformHeading =
    hc.platform_heading && hc.platform_heading !== "Live NSE & BSE execution desk"
      ? hc.platform_heading
      : "NIFTY & BANK NIFTY Trading Platform";
  const platformSubtitle =
    hc.platform_subtitle &&
    hc.platform_subtitle !==
      "NIFTY, BANK NIFTY, SENSEX, and top stocks with TradingView charts and live risk guardrails."
      ? hc.platform_subtitle
      : "Monitor NIFTY, BANK NIFTY, SENSEX, and FINNIFTY charts alongside simulated evaluation risk limits, drawdown metrics, and account progress inside your dashboard.";

  return (
    <section
      data-reveal="slide-right"
      className="home-band"
      aria-labelledby="platform-heading"
    >
      <div className="container-xl platform-preview">
        <div>
          <div className="home-eyebrow">
            {hc.platform_eyebrow || "Trading platform"}
          </div>
          <h2
            id="platform-heading"
            className="font-display text-3xl md:text-5xl leading-tight mt-3"
          >
            {platformHeading}
          </h2>
          <p className="text-[var(--muted)] mt-4 max-w-md">
            {platformSubtitle}
          </p>
          <ul className="platform-points">
            <li>
              <LineChart size={17} /> Built-in candlestick charts for NIFTY, BANK NIFTY, SENSEX &amp; FINNIFTY
            </li>
            <li>
              <ShieldCheck size={17} /> {er.daily_loss_limit_pct ?? 5}% daily &amp;{" "}
              {er.max_loss_limit ?? 20}% max loss risk tracking
            </li>
            <li>
              <Clock3 size={17} /> {er.profit_target_pct ?? 8}% target ·{" "}
              {er.min_trading_days ?? 10}+ trading days monitored in dashboard
            </li>
          </ul>
          <Button asChild variant="outline" className="mt-6">
            <Link to={terminalHref} data-testid="home-platform-cta">
              {hc.platform_cta || "Open Trader Terminal"} <ArrowRight />
            </Link>
          </Button>
        </div>
        <div
          ref={previewRef}
          data-parallax="0.06"
          className="platform-mock platform-mock--glass parallax-layer"
          aria-label="Live NSE and BSE TradingView platform preview"
        >
          <div className="platform-mock-top items-center flex-wrap gap-2">
            <div className="flex items-center gap-2.5 tabular-nums flex-wrap">
              <div className="seg">
                {PREVIEW_SYMBOLS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={sym === s ? "is-on" : ""}
                    onClick={() => setSym(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <PlatformLiveQuoteBadge
                symbol={sym}
                initialQuote={previewQuote}
                marketStatus={marketStatus}
              />
            </div>
            <strong>
              {marketStatus === "LIVE" ? "Live NSE/BSE" : "Last Close"}
            </strong>
          </div>
          <div className="my-2">
            {marketStatus === "LIVE" && previewQuote?.tickLive && (
              <p className="text-xs text-[var(--muted)]" role="status">
                Simulated fallback — waiting for a provider quote.
              </p>
            )}
            {paused ? (
              chartPlaceholder
            ) : (
              <Suspense fallback={chartPlaceholder}>
                <CandleChart
                  candles={liveCandles}
                  timeframe="5m"
                  quote={previewQuote}
                  height={270}
                  prevClose={previewQuote?.prevClose ?? null}
                  loading={loading}
                  refreshing={refreshing}
                  showEma
                  showDrawingTools={false}
                  showIndicatorMenu={false}
                  symbol={sym}
                  onRetry={refreshPreviewCandles}
                />
              </Suspense>
            )}
          </div>
          <div className="platform-mock-panel">
            <div className="text-right font-mono tabular-nums">
              <small>
                Daily cap {er.daily_loss_limit_pct ?? 5}% · Max DD{" "}
                {er.max_loss_limit ?? 20}%
              </small>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function safeLeaderboardAvatar(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^\/(?!\/)/.test(raw)) return raw;
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch {
    return "";
  }
}

function LeaderboardAvatar({ row }) {
  const [broken, setBroken] = useState(false);
  const name = row?.name || row?.trader_name || "Trader";
  const initial = String(name).trim().charAt(0).toUpperCase() || "T";
  const src = broken ? "" : safeLeaderboardAvatar(row?.avatar_url);

  return (
    <div className="board-avatar" aria-hidden={!src ? "true" : undefined}>
      {src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
}

/* ---------- Monthly top 10 leaderboard ---------- */
const SAMPLE_BOARD = Array.from({ length: 10 }, (_, i) => ({
  id: `s${i}`,
  name: `Sample trader ${i + 1}`,
  trader_id: `IF-SAMPLE-${101 + i}`,
  total_payout: 0,
  profit_pct: null,
  sample: true,
}));
const LEADERBOARD_CACHE_KEY = "if_leaderboard_v1";

export function MonthlyLeaderboard({ initialRows } = {}) {
  const { settings, syncVersion } = useSettings();
  const hc = settings.home_copy || {};
  const [rows, setRows] = useState(() => (Array.isArray(initialRows) ? initialRows : null));
  useEffect(() => {
    let alive = true;
    const hasInitial = Array.isArray(initialRows);
    if (hasInitial && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LEADERBOARD_CACHE_KEY, JSON.stringify(initialRows));
      } catch {
        // ignore storage errors
      }
      if (syncVersion === 0) return () => {
        alive = false;
      };
    }
    if (!hasInitial && typeof window !== "undefined") {
      try {
        const cached = window.localStorage.getItem(LEADERBOARD_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) setRows(parsed);
        }
      } catch {
        // ignore storage errors
      }
    }
    api
      .get("/leaderboard", {
        params: syncVersion > 0 ? { limit: 10, _refresh: syncVersion } : { limit: 10 },
      })
      .then((r) => {
        if (!alive) return;
        const next = Array.isArray(r.data) ? r.data : [];
        setRows(next);
        try {
          window.localStorage.setItem(LEADERBOARD_CACHE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => {
        if (alive) setRows((prev) => (Array.isArray(prev) ? prev : []));
      });
    return () => {
      alive = false;
    };
  }, [syncVersion, initialRows]);
  const [monthLabel] = useState(() => {
    try {
      return new Date().toLocaleString("en-IN", {
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      });
    } catch {
      return "";
    }
  });
  const isLoading = rows === null;
  const sample = rows !== null && rows.length === 0;
  const list = sample ? SAMPLE_BOARD : Array.isArray(rows) ? rows : [];
  const icons = [Crown, Trophy, Medal];
  return (
    <section
      data-reveal="fade"
      className="home-band"
      aria-labelledby="board-heading"
    >
      <div className="container-xl">
        <div className="home-section-heading">
          <div>
            <div className="home-eyebrow" suppressHydrationWarning>
              {hc.leaderboard_eyebrow_prefix || "Monthly leaderboard"}
              {monthLabel ? ` · ${monthLabel}` : ""}
            </div>
            <h2 id="board-heading" className="font-display">
              {hc.leaderboard_heading || "Top 10 traders this month"}
            </h2>
            <p>
              {hc.leaderboard_subtitle ||
                "Ranked by verified performance and payouts."}
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/leaderboard">
              {hc.leaderboard_cta || "Full leaderboard"} <ArrowRight />
            </Link>
          </Button>
        </div>
        {sample && (
          <div className="sample-note">
            Sample data — the live ranking appears here once this month's
            results are published.
          </div>
        )}
        <ol data-reveal data-stagger className="board-list">
          {isLoading
            ? Array.from({ length: 3 }, (_, i) => (
                <li
                  key={`skel-${i}`}
                  className="board-row opacity-50 animate-pulse"
                  aria-hidden="true"
                >
                  <span className="board-rank">{i + 1}</span>
                  <div className="board-avatar">
                    <span>•</span>
                  </div>
                  <div className="board-name">
                    <strong>Loading leaderboard…</strong>
                    <small>Fetching top traders</small>
                  </div>
                  <div className="board-stat" />
                  <div className="board-payout font-display">—</div>
                </li>
              ))
            : list.slice(0, 10).map((r, i) => {
                const Icon = icons[i];
                return (
                  <li
                    key={r.id || i}
                    className={`board-row ${i < 3 ? `is-top is-top-${i + 1}` : ""} ${r.sample ? "is-sample" : ""}`}
                    data-testid={`home-board-row-${i}`}
                  >
                    <span className="board-rank">
                      {Icon ? <Icon size={18} /> : i + 1}
                    </span>
                    <LeaderboardAvatar row={r} />
                    <div className="board-name">
                      <strong>{r.name || r.trader_name}</strong>
                      <small>{r.trader_id || r.plan || r.city || ""}</small>
                    </div>
                    <div className="board-stat">
                      <small>{r.profit_pct != null ? "Return" : ""}</small>
                      {r.profit_pct != null ? `${r.profit_pct}%` : ""}
                    </div>
                    <div className="board-payout font-display">
                      {r.sample ? "—" : formatINR(Number(r.total_payout) || 0)}
                    </div>
                  </li>
                );
              })}
        </ol>
      </div>
    </section>
  );
}

const WHY_ICONS = {
  Scale,
  Wallet,
  Sparkles,
  ShieldCheck,
  LineChart,
  Headphones,
  Target,
  Trophy,
  Zap,
  Clock3,
};

const DEFAULT_WHY_ITEMS = [
  {
    icon: "Scale",
    t: "Transparent Trading Rules",
    d: "Every profit target, drawdown limit, and trading-day rule is published clearly before you choose a challenge.",
  },
  {
    icon: "Sparkles",
    t: "Indian Stock Market Focus",
    d: "Built around NIFTY, BANK NIFTY, and INR-denominated accounts with no foreign-currency conversion fees.",
  },
  {
    icon: "Wallet",
    t: "Multiple Funding Programs",
    d: "Pick from Classic Challenges, 1-Step evaluations, or Instant Funding with a one-time INR fee and no subscription.",
  },
  {
    icon: "Clock3",
    t: "Clearly Defined Profit Sharing",
    d: "Published profit splits of 70% on Classic Challenges and 80%–90% on Track 02 programs with no hidden recurring charges.",
  },
  {
    icon: "ShieldCheck",
    t: "Payout Information and Verification",
    d: "Check published INR payout records in our tracker or look up any Payout ID with last-4 UTR masking.",
  },
  {
    icon: "Headphones",
    t: "Trader Support and Dashboard",
    d: "Track account metrics, risk caps, and evaluation progress in one dashboard with support via WhatsApp, email, and phone.",
  },
];

/* ---------- Why choose IndiFunded ---------- */
export function WhyChoose() {
  const { settings } = useSettings();
  const wc = settings.why_choose || {};
  const isLegacyDefaultHeading =
    !wc.heading || wc.heading === "Built for traders who take it seriously";
  const heading = isLegacyDefaultHeading
    ? "Why Choose IndiFunded – An Indian Prop Trading Platform?"
    : wc.heading;
  const items = wc.items && wc.items.length ? wc.items : DEFAULT_WHY_ITEMS;
  return (
    <section
      data-reveal="scale"
      className="home-band"
      aria-labelledby="why-heading"
    >
      <div className="container-xl">
        <div className="home-section-heading">
          <div>
            <div className="home-eyebrow">{wc.eyebrow || "Why IndiFunded"}</div>
            <h2 id="why-heading" className="font-display">
              {heading}
            </h2>
          </div>
        </div>
        <div className="why-grid" data-testid="why-choose-grid">
          {items.map((item, idx) => {
            const Icon =
              WHY_ICONS[item.icon] ||
              WHY_ICONS[DEFAULT_WHY_ITEMS[idx % 6]?.icon] ||
              ShieldCheck;
            return (
              <div
                key={`${item.t}-${idx}`}
                data-reveal="scale"
                data-reveal-delay={String((idx % 4) + 1)}
                className="why-item tx-morph"
              >
                <span className="why-icon">
                  <Icon size={18} />
                </span>
                <h3 className="font-display">{item.t}</h3>
                <p>{item.d}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
