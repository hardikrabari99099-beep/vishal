import { useEffect, useState } from "react";
import {
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Wallet,
  Trophy,
  Zap,
  BadgeIndianRupee,
} from "lucide-react";
import { useLiveMarketQuotes, formatPrice } from "../lib/useLiveMarket";
import { useOffscreenPause } from "../lib/useOffscreenPause";

const candles = Array.from({ length: 22 }, (_, i) => {
  const base = Number((120 - i * 3.6 + Math.sin(i * 1.3) * 14).toFixed(2));
  const up = i % 3 !== 1;
  return { x: 20 + i * 27, y: base, h: 18 + ((i * 7) % 26), up };
});

const equityLinePath = `M20 ${candles[0].y} ${candles.map((c) => `L${c.x + 5} ${c.y}`).join(" ")}`;
const apexCandle = candles[candles.length - 1];

const HERO_SPARKS = [
  { left: "12%", size: 4, dur: "7.2s", delay: "-1.1s", gold: false },
  { left: "24%", size: 3, dur: "8.8s", delay: "-4.3s", gold: true },
  { left: "36%", size: 5, dur: "6.6s", delay: "-2.4s", gold: false },
  { left: "49%", size: 3, dur: "9.4s", delay: "-5.7s", gold: true },
  { left: "61%", size: 4, dur: "7.8s", delay: "-0.8s", gold: false },
  { left: "73%", size: 5, dur: "6.9s", delay: "-3.6s", gold: true },
  { left: "84%", size: 3, dur: "8.2s", delay: "-6.1s", gold: false },
  { left: "92%", size: 4, dur: "7.5s", delay: "-2.0s", gold: true },
];

export function HeroFX() {
  const [heroRef, heroPaused] = useOffscreenPause("0px");
  return (
    <div
      ref={heroRef}
      className={`hero-fx ${heroPaused ? "is-fx-paused" : ""}`}
      aria-hidden="true"
    >
      <div className="hero-aurora" />
      <div className="hero-scanline" />
      <div className="hero-grid" />
      <span className="hero-orb hero-orb-a" />
      <span className="hero-orb hero-orb-b" />
      <div className="hero-sparks">
        {HERO_SPARKS.map((sp, idx) => (
          <span
            key={idx}
            className={`hero-spark ${sp.gold ? "is-gold" : ""}`}
            style={{
              left: sp.left,
              width: `${sp.size}px`,
              height: `${sp.size}px`,
              animationDuration: sp.dur,
              animationDelay: sp.delay,
            }}
          />
        ))}
      </div>
      <svg
        className="hero-chart"
        viewBox="0 0 620 200"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="hfill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".42" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="hbeam" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.15" />
            <stop offset="50%" stopColor="#fde68a" stopOpacity="1" />
            <stop offset="100%" stopColor="#6ee7b7" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id="hbeam2" x1="0%" x2="100%" y1="0%" y2="0%">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.05" />
            <stop offset="50%" stopColor="#34d399" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#fde68a" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        {candles.map((c, i) => {
          const isPulseCandle = c.up && i % 4 === 0;
          return (
            <g
              key={i}
              className={`hero-candle ${isPulseCandle ? "hero-candle-live" : ""}`}
              style={
                isPulseCandle
                  ? { animationDelay: `${(i * 0.35).toFixed(2)}s` }
                  : undefined
              }
            >
              <line
                x1={c.x + 5}
                x2={c.x + 5}
                y1={c.y - 10}
                y2={c.y + c.h + 10}
              />
              <rect
                x={c.x}
                y={c.y}
                width="10"
                height={c.h}
                rx="2"
                className={c.up ? "up" : "down"}
              />
            </g>
          );
        })}
        <path
          className="hero-line-fill"
          d={`${equityLinePath} L620 200 L20 200Z`}
          fill="url(#hfill)"
        />
        <path className="hero-line" d={equityLinePath} />
        <path
          className="hero-line-beam"
          d={equityLinePath}
          stroke="url(#hbeam)"
        />
        <path
          className="hero-line-beam hero-line-beam-2"
          d={equityLinePath}
          stroke="url(#hbeam2)"
        />
        <circle
          className="hero-apex-ring"
          cx={apexCandle.x + 5}
          cy={apexCandle.y}
          r="9"
        />
        <circle
          className="hero-apex-dot"
          cx={apexCandle.x + 5}
          cy={apexCandle.y}
          r="3.8"
        />
      </svg>
      <div className="hero-float hero-float-1">
        <span className="hero-float-dot" />
        <TrendingUp />{" "}
        <div>
          <strong>+8.4%</strong>
          <span>Phase target hit</span>
        </div>
      </div>
    </div>
  );
}

const staticTicks = [
  [Wallet, "Up to 90% profit split"],
  [Trophy, "Funded up to ₹10,00,000"],
  [ShieldCheck, "Clear, published rules"],
  [BadgeIndianRupee, "8-day & 15-day payouts"],
  [Zap, "7-day full refund if no trade"],
];

const TICKER_SYMBOLS = [
  "NIFTY",
  "BANKNIFTY",
  "SENSEX",
  "RELIANCE",
  "TCS",
  "HDFCBANK",
  "INFY",
  "SBIN",
];

export function Ticker() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  const { quotes, flashMap, marketStatus } = useLiveMarketQuotes(
    TICKER_SYMBOLS,
    {
      enabled: mounted,
      pollMs: 6000,
      microTick: true,
    },
  );
  const [tickerRef, tickerPaused] = useOffscreenPause("160px 0px");
  const hasQuotes = quotes.length > 0;
  const isLive = marketStatus === "LIVE";

  return (
    <div
      ref={tickerRef}
      className={`home-ticker ${tickerPaused ? "is-marquee-paused" : ""}`}
      aria-label="Live NSE and BSE market prices"
      data-testid="home-price-ticker"
    >
      <div className="home-ticker-track">
        {[0, 1].map((k) => (
          <div
            className="home-ticker-group"
            key={k}
            aria-hidden={k === 1 ? "true" : undefined}
          >
            {hasQuotes
              ? quotes.map((q) => {
                  const up = q.changePct >= 0;
                  const Icon = up ? TrendingUp : TrendingDown;
                  const flash = isLive ? flashMap?.[q.symbol] : "";
                  const flashCls =
                    flash === "up"
                      ? "price-tick-up"
                      : flash === "down"
                        ? "price-tick-down"
                        : "";
                  return (
                    <span
                      key={`${k}-${q.symbol}`}
                      className="home-ticker-item tabular-nums"
                    >
                      <Icon
                        size={14}
                        className={up ? "ticker-ico-up" : "ticker-ico-down"}
                      />
                      <strong className="ticker-sym">{q.symbol}</strong>
                      <em className="ticker-ex">{q.exchange}</em>
                      <strong className={`ticker-px ${flashCls}`}>
                        {q.kind === "EQUITY"
                          ? `₹${formatPrice(q.ltp)}`
                          : formatPrice(q.ltp)}
                      </strong>
                      <em
                        className={
                          up ? "ticker-chg is-up" : "ticker-chg is-down"
                        }
                      >
                        {up ? "+" : ""}
                        {q.changePct.toFixed(2)}%
                      </em>
                    </span>
                  );
                })
              : null}
            {staticTicks.map(([Icon, t], i) => (
              <span key={`${k}-s-${i}`} className="home-ticker-item">
                <Icon size={14} />
                {t}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
