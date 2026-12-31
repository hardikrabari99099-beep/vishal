import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
} from "lightweight-charts";
import { SlidersHorizontal, X } from "lucide-react";
import { formatPrice } from "../lib/useLiveMarket";
import { applyLiveQuoteToCandle } from "../lib/chart-live-quote";
import {
  DEFAULT_INDICATORS,
  INDICATOR_DEFS,
  computeAllIndicators,
  loadSavedIndicators,
  saveIndicators,
} from "../lib/chart-indicators";
import { ChartDrawingLayer } from "./ChartDrawingLayer";
import { useTheme } from "../context/ThemeContext";

export const TV_CHART_COLORS = {
  up: "#089981",
  down: "#F23645",
  volUp: "rgba(8, 153, 129, 0.38)",
  volDown: "rgba(242, 54, 69, 0.38)",
  areaTop: "rgba(8, 153, 129, 0.24)",
  areaBottom: "rgba(8, 153, 129, 0.01)",
};

export const TV_TIME_SCALE_DEFAULTS = {
  rightOffset: 15,
  barSpacing: 9,
  minBarSpacing: 2.5,
  maxBarSpacing: 32,
  fixRightEdge: false,
  fixLeftEdge: false,
  shiftVisibleRangeOnNewBar: false,
};

function isOptionChartSymbol(symbol) {
  return /(CE|PE)$/i.test(String(symbol || "").trim());
}

function isHighVolChartSymbol(symbol) {
  const upper = String(symbol || "").trim().toUpperCase();
  return upper === "INDIAVIX" || isOptionChartSymbol(upper);
}

function normalizeCandles(candles, symbol = "", timeframe = "") {
  if (!Array.isArray(candles) || !candles.length) return [];
  const seen = new Set();
  const normalized = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (!c) continue;
    let t = Number(c.time);
    if (!Number.isFinite(t) || t <= 0) {
      t = 1700000000 + i * 300;
    } else if (t > 1e12) {
      t = Math.floor(t / 1000);
    } else {
      t = Math.floor(t);
    }
    while (seen.has(t)) t += 1;
    seen.add(t);
    const open = Number(c.open);
    const high = Number(c.high);
    const low = Number(c.low);
    const close = Number(c.close);
    if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0))
      continue;
    normalized.push({
      time: t,
      open,
      high: Math.max(open, high, low, close),
      low: Math.min(open, high, low, close),
      close,
      volume: Number(c.volume || 0),
      label: c.label || "",
    });
  }
  normalized.sort((a, b) => a.time - b.time);

  // Drop isolated catastrophic intraday bar spikes (e.g. poisoned cache or bad feed print)
  // on indices, futures, and equities so a single glitch never squashes the entire chart.
  if (
    timeframe !== "1D" &&
    normalized.length >= 10 &&
    !isHighVolChartSymbol(symbol)
  ) {
    const closes = normalized
      .map((b) => b.close)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    const medianClose = closes[Math.floor(closes.length / 2)] || 0;
    if (medianClose > 0) {
      const cleaned = [];
      for (let i = 0; i < normalized.length; i++) {
        const cur = normalized[i];
        const prev = cleaned.length ? cleaned[cleaned.length - 1] : null;
        const next = i < normalized.length - 1 ? normalized[i + 1] : null;
        const vsMedian = Math.abs(cur.close / medianClose - 1);
        const vsPrev = prev ? Math.abs(cur.close / prev.close - 1) : 0;
        const nextMatchesPrev =
          !next || !prev || Math.abs(next.close / prev.close - 1) <= 0.1;
        if (vsMedian > 0.25 && vsPrev > 0.15 && nextMatchesPrev) {
          continue;
        }
        cleaned.push(cur);
      }
      if (cleaned.length >= Math.max(5, Math.floor(normalized.length * 0.5))) {
        return cleaned;
      }
    }
  }
  return normalized;
}

function formatIstTime(unixSec) {
  try {
    const d = new Date(Number(unixSec) * 1000);
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  } catch {
    return "";
  }
}

function formatIstTick(unixSec, tickMarkType) {
  const opts = { timeZone: "Asia/Kolkata" };
  if (tickMarkType === 0) opts.year = "numeric";
  else if (tickMarkType === 1) opts.month = "short";
  else if (tickMarkType === 2) opts.day = "numeric";
  else {
    opts.hour = "2-digit";
    opts.minute = "2-digit";
    opts.hour12 = false;
  }
  try {
    return new Date(Number(unixSec) * 1000).toLocaleString("en-IN", opts);
  } catch {
    return "";
  }
}

function buildLookup(seriesArr) {
  const map = new Map();
  if (!Array.isArray(seriesArr)) return map;
  for (let i = 0; i < seriesArr.length; i++) {
    map.set(seriesArr[i].time, seriesArr[i]);
  }
  return map;
}

function IndicatorMenu({ indicators, onToggle, onReset, compact = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const activeCount = INDICATOR_DEFS.filter((d) => indicators[d.id]).length;
  const overlays = INDICATOR_DEFS.filter((d) => d.group === "overlay");
  const oscillators = INDICATOR_DEFS.filter((d) => d.group === "oscillator");

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-testid="chart-indicators-btn"
        title="Indicators & Studies"
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono transition cursor-pointer ${
          compact ? "text-[10px]" : "text-[11px]"
        } ${
          open || activeCount > 0
            ? "border-[var(--emerald)]/50 bg-[var(--emerald)]/10 text-[var(--emerald)]"
            : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]"
        }`}
      >
        <SlidersHorizontal size={11} />
        <span>{compact ? "fx" : "Indicators"}</span>
        {activeCount > 0 && (
          <span className="rounded bg-[var(--emerald)]/20 px-1 text-[9px] font-bold">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-1.5 z-40 w-64 rounded-xl border border-[var(--border-hi)] bg-[var(--bg-2)] p-2.5 shadow-2xl"
          role="dialog"
          aria-label="Chart indicators"
          data-testid="chart-indicators-menu"
        >
          <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[var(--border)]">
            <span className="text-[11px] font-semibold text-[var(--text)]">
              Technical Indicators
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onReset}
                className="text-[10px] font-mono text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-0.5 text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                aria-label="Close indicators"
              >
                <X size={12} />
              </button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto custom-scrollbar space-y-2">
            <div>
              <div className="text-[9px] font-mono uppercase tracking-wider text-[var(--muted-2)] px-1 mb-1">
                Overlays
              </div>
              <div className="space-y-0.5">
                {overlays.map((d) => {
                  const on = Boolean(indicators[d.id]);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onToggle(d.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition cursor-pointer ${
                        on
                          ? "bg-[var(--emerald)]/12 text-[var(--text)]"
                          : "hover:bg-[var(--bg)] text-[var(--muted)]"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: d.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono font-semibold truncate">
                            {d.label}
                          </div>
                          <div className="text-[9px] text-[var(--muted-2)] truncate">
                            {d.desc}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded shrink-0 ${
                          on
                            ? "bg-[var(--emerald)] text-white"
                            : "bg-[var(--bg)] text-[var(--muted-2)]"
                        }`}
                      >
                        {on ? "ON" : "OFF"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[9px] font-mono uppercase tracking-wider text-[var(--muted-2)] px-1 mb-1 pt-1 border-t border-[var(--border)]">
                Oscillators (Sub-Pane)
              </div>
              <div className="space-y-0.5">
                {oscillators.map((d) => {
                  const on = Boolean(indicators[d.id]);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onToggle(d.id)}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition cursor-pointer ${
                        on
                          ? "bg-[var(--emerald)]/12 text-[var(--text)]"
                          : "hover:bg-[var(--bg)] text-[var(--muted)]"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: d.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono font-semibold truncate">
                            {d.label}
                          </div>
                          <div className="text-[9px] text-[var(--muted-2)] truncate">
                            {d.desc}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded shrink-0 ${
                          on
                            ? "bg-[var(--emerald)] text-white"
                            : "bg-[var(--bg)] text-[var(--muted-2)]"
                        }`}
                      >
                        {on ? "ON" : "OFF"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* Isolated OHLC + Live Tick + Active Indicator Readout so hovering crosshair or receiving sub-second ticks NEVER re-renders CandleChart */
const ChartOhlcBar = memo(function ChartOhlcBar({
  baseLastBar,
  baseLastEma,
  baseIndicatorReadouts,
  indicators,
  onToggleIndicator,
  onResetIndicators,
  showIndicatorMenu,
  compact,
  symbol,
  isLive = false,
  registerHoverHandler,
  registerLiveHandler,
}) {
  const [hoveredBar, setHoveredBar] = useState(null);
  const [liveTail, setLiveTail] = useState(null);
  const [closeTickDir, setCloseTickDir] = useState("");
  const prevCloseTickRef = useRef(null);
  const tickTimerRef = useRef(null);

  useEffect(() => {
    setHoveredBar(null);
    setLiveTail(null);
    setCloseTickDir("");
    prevCloseTickRef.current = null;
  }, [symbol, baseLastBar?.time]);

  useEffect(() => {
    if (!isLive) {
      setCloseTickDir("");
      setLiveTail(null);
      if (tickTimerRef.current) {
        clearTimeout(tickTimerRef.current);
        tickTimerRef.current = null;
      }
    }
  }, [isLive]);

  useEffect(() => {
    if (!registerHoverHandler) return undefined;
    return registerHoverHandler((match) => {
      setHoveredBar(match || null);
    });
  }, [registerHoverHandler]);

  useEffect(() => {
    if (!registerLiveHandler) return undefined;
    return registerLiveHandler((nextTail) => {
      if (!nextTail?.bar) return;
      const c = Number(nextTail.bar.close);
      if (isLive && Number.isFinite(c) && c > 0) {
        if (
          prevCloseTickRef.current !== null &&
          prevCloseTickRef.current !== c
        ) {
          setCloseTickDir(c > prevCloseTickRef.current ? "up" : "down");
          if (tickTimerRef.current) clearTimeout(tickTimerRef.current);
          tickTimerRef.current = setTimeout(() => setCloseTickDir(""), 200);
        }
        prevCloseTickRef.current = c;
      }
      setLiveTail(nextTail);
    });
  }, [registerLiveHandler, isLive]);

  useEffect(() => {
    const c = Number(baseLastBar?.close);
    if (!Number.isFinite(c) || c <= 0) return;
    if (
      isLive &&
      prevCloseTickRef.current !== null &&
      prevCloseTickRef.current !== c
    ) {
      setCloseTickDir(c > prevCloseTickRef.current ? "up" : "down");
      if (tickTimerRef.current) clearTimeout(tickTimerRef.current);
      tickTimerRef.current = setTimeout(() => setCloseTickDir(""), 200);
    }
    prevCloseTickRef.current = c;
  }, [baseLastBar?.close, isLive]);

  useEffect(() => {
    return () => {
      if (tickTimerRef.current) clearTimeout(tickTimerRef.current);
    };
  }, []);

  const currentLatest =
    liveTail && liveTail.bar?.time === baseLastBar?.time
      ? liveTail.bar
      : baseLastBar;
  const activeBar = hoveredBar || currentLatest;

  const activeEma =
    hoveredBar?.ema ??
    (liveTail && liveTail.bar?.time === baseLastBar?.time
      ? liveTail.ema
      : baseLastEma);
  const barChg =
    activeBar && activeBar.open
      ? ((activeBar.close - activeBar.open) / activeBar.open) * 100
      : 0;

  const readouts = hoveredBar?.readouts || baseIndicatorReadouts || {};

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-1.5 font-mono text-[var(--muted)] mb-1.5 tabular-nums shrink-0 px-0.5 ${
        compact ? "text-[10px]" : "text-xs"
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
        {activeBar && (
          <>
            {!compact && (
              <span className="text-[var(--text)] font-medium">
                {activeBar.label || formatIstTime(activeBar.time) || "Latest"}
              </span>
            )}
            <span>
              O{" "}
              <strong className="text-[var(--text)]">
                {formatPrice(activeBar.open)}
              </strong>
            </span>
            <span>
              H{" "}
              <strong className="text-[var(--emerald)]">
                {formatPrice(activeBar.high)}
              </strong>
            </span>
            <span>
              L{" "}
              <strong className="text-[var(--rose)]">
                {formatPrice(activeBar.low)}
              </strong>
            </span>
            <span>
              C{" "}
              <strong
                className={`rounded px-0.5 ${
                  !hoveredBar && closeTickDir === "up"
                    ? "price-tick-up text-[#089981]"
                    : !hoveredBar && closeTickDir === "down"
                      ? "price-tick-down text-[#F23645]"
                      : activeBar.close >= activeBar.open
                        ? "text-[var(--emerald)]"
                        : "text-[var(--rose)]"
                }`}
              >
                {formatPrice(activeBar.close)}
              </strong>
            </span>
            <span
              className={`font-semibold ${
                barChg >= 0 ? "text-[var(--emerald)]" : "text-[var(--rose)]"
              }`}
            >
              {barChg >= 0 ? "+" : ""}
              {barChg.toFixed(2)}%
            </span>
          </>
        )}

        {/* Active indicator legend chips */}
        {indicators?.ema20 && activeEma != null && (
          <span className="text-amber-500">
            EMA20 <strong>{formatPrice(activeEma)}</strong>
          </span>
        )}
        {indicators?.ema9 && readouts.ema9 != null && (
          <span style={{ color: "#38bdf8" }}>
            EMA9 <strong>{formatPrice(readouts.ema9)}</strong>
          </span>
        )}
        {indicators?.ema50 && readouts.ema50 != null && !compact && (
          <span style={{ color: "#a855f7" }}>
            EMA50 <strong>{formatPrice(readouts.ema50)}</strong>
          </span>
        )}
        {indicators?.ema200 && readouts.ema200 != null && !compact && (
          <span style={{ color: "#ec4899" }}>
            EMA200 <strong>{formatPrice(readouts.ema200)}</strong>
          </span>
        )}
        {indicators?.sma20 && readouts.sma20 != null && !compact && (
          <span style={{ color: "#14b8a6" }}>
            SMA20 <strong>{formatPrice(readouts.sma20)}</strong>
          </span>
        )}
        {indicators?.sma50 && readouts.sma50 != null && !compact && (
          <span style={{ color: "#f97316" }}>
            SMA50 <strong>{formatPrice(readouts.sma50)}</strong>
          </span>
        )}
        {indicators?.vwap && readouts.vwap != null && (
          <span style={{ color: "#eab308" }}>
            VWAP <strong>{formatPrice(readouts.vwap)}</strong>
          </span>
        )}
        {indicators?.supertrend && readouts.supertrend != null && (
          <span
            style={{
              color: readouts.supertrendDir === -1 ? "#F23645" : "#089981",
            }}
          >
            ST <strong>{formatPrice(readouts.supertrend)}</strong>
          </span>
        )}
        {indicators?.rsi && readouts.rsi != null && (
          <span style={{ color: "#c084fc" }}>
            RSI <strong>{Number(readouts.rsi).toFixed(1)}</strong>
          </span>
        )}
        {indicators?.macd && readouts.macd != null && (
          <span style={{ color: "#38bdf8" }}>
            MACD <strong>{Number(readouts.macd).toFixed(1)}</strong>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {showIndicatorMenu && (
          <IndicatorMenu
            indicators={indicators}
            onToggle={onToggleIndicator}
            onReset={onResetIndicators}
            compact={compact}
          />
        )}
        {!compact && (
          <span className="text-[10px] uppercase tracking-wider text-[var(--muted-2)]">
            TradingView{symbol ? ` · ${symbol}` : ""}
          </span>
        )}
      </div>
    </div>
  );
});

/* ---------- TradingView Lightweight Charts interactive OHLC + Indicators + Drawings + Oscillators ---------- */
export const CandleChart = memo(function CandleChart({
  candles,
  height = 360,
  fillContainer = false,
  loading = false,
  refreshing = false,
  mode = "candle",
  showEma = true,
  indicators: controlledIndicators = null,
  onIndicatorsChange = null,
  showIndicatorMenu = true,
  showDrawingTools = true,
  compact = false,
  symbol = "",
  timeframe = "",
  quote = null,
  prevClose = null,
  onRetry = null,
}) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";

  // Uncontrolled indicator state persisted in localStorage, synced with legacy `showEma` prop
  const [localIndicators, setLocalIndicators] = useState(() =>
    loadSavedIndicators(showEma),
  );
  const prevShowEmaPropRef = useRef(showEma);

  useEffect(() => {
    if (controlledIndicators) return;
    if (prevShowEmaPropRef.current !== showEma) {
      prevShowEmaPropRef.current = showEma;
      setLocalIndicators((prev) => {
        const next = { ...prev, ema20: Boolean(showEma) };
        saveIndicators(next);
        return next;
      });
    }
  }, [showEma, controlledIndicators]);

  const activeIndicators = controlledIndicators || localIndicators;
  const effectiveShowEma = Boolean(activeIndicators.ema20);
  const hasRsi = Boolean(activeIndicators.rsi);
  const hasMacd = Boolean(activeIndicators.macd);
  const showVolume = activeIndicators.volume !== false;

  const handleToggleIndicator = useCallback(
    (id) => {
      const next = { ...activeIndicators, [id]: !activeIndicators[id] };
      if (controlledIndicators && typeof onIndicatorsChange === "function") {
        onIndicatorsChange(next);
      } else {
        setLocalIndicators(next);
        saveIndicators(next);
        if (typeof onIndicatorsChange === "function") onIndicatorsChange(next);
      }
    },
    [activeIndicators, controlledIndicators, onIndicatorsChange],
  );

  const handleResetIndicators = useCallback(() => {
    const next = { ...DEFAULT_INDICATORS };
    if (controlledIndicators && typeof onIndicatorsChange === "function") {
      onIndicatorsChange(next);
    } else {
      setLocalIndicators(next);
      saveIndicators(next);
      if (typeof onIndicatorsChange === "function") onIndicatorsChange(next);
    }
  }, [controlledIndicators, onIndicatorsChange]);

  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRefs = useRef({});
  const prevCloseLineRef = useRef(null);
  const prevCloseSeriesRef = useRef(null);
  const fittedKeyRef = useRef("");
  const lastMeasuredWidthRef = useRef(0);
  const barsCountRef = useRef(0);
  const simulatedBarRef = useRef(false);
  const redrawSubsRef = useRef(new Set());

  const hoverSubRef = useRef(null);
  const liveSubRef = useRef(null);
  const modeRef = useRef(mode);
  const showEmaRef = useRef(effectiveShowEma);
  modeRef.current = mode;
  showEmaRef.current = effectiveShowEma;

  const liveTailStateRef = useRef({
    lastBar: null,
    prevEma: null,
    lastEma: null,
  });

  const renderedStateRef = useRef({
    symbol: "",
    timeframe: "",
    mode: "",
    indicatorsKey: "",
    isLight: null,
    count: 0,
    firstTime: 0,
    lastTime: 0,
    prevCloseKey: "",
  });

  const bars = useMemo(
    () => normalizeCandles(candles, symbol, timeframe),
    [candles, symbol, timeframe],
  );
  const barsRef = useRef(bars);
  barsRef.current = bars;
  barsCountRef.current = bars.length;

  const indicatorsKey = useMemo(
    () =>
      INDICATOR_DEFS.filter((d) => activeIndicators[d.id])
        .map((d) => d.id)
        .join(","),
    [activeIndicators],
  );

  const computed = useMemo(
    () => computeAllIndicators(bars, activeIndicators),
    [bars, activeIndicators],
  );

  const ema20 = computed.ema20;

  const barByTime = useMemo(() => {
    const map = new Map();
    const mEma9 = buildLookup(computed.ema9);
    const mEma20 = buildLookup(computed.ema20);
    const mEma50 = buildLookup(computed.ema50);
    const mEma200 = buildLookup(computed.ema200);
    const mSma20 = buildLookup(computed.sma20);
    const mSma50 = buildLookup(computed.sma50);
    const mVwap = buildLookup(computed.vwap);
    const mSt = buildLookup(computed.supertrend);
    const mRsi = buildLookup(computed.rsi);
    const mMacd = buildLookup(computed.macd.macd);

    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      const t = b.time;
      const stPt = mSt.get(t);
      map.set(t, {
        ...b,
        ema: mEma20.get(t)?.value,
        readouts: {
          ema9: mEma9.get(t)?.value,
          ema20: mEma20.get(t)?.value,
          ema50: mEma50.get(t)?.value,
          ema200: mEma200.get(t)?.value,
          sma20: mSma20.get(t)?.value,
          sma50: mSma50.get(t)?.value,
          vwap: mVwap.get(t)?.value,
          supertrend: stPt?.value,
          supertrendDir: stPt?.trend,
          rsi: mRsi.get(t)?.value,
          macd: mMacd.get(t)?.value,
        },
      });
    }
    return map;
  }, [bars, computed]);

  const barByTimeRef = useRef(barByTime);
  barByTimeRef.current = barByTime;

  const baseIndicatorReadouts = useMemo(() => {
    const last = (arr) => (arr && arr.length ? arr[arr.length - 1] : null);
    const stLast = last(computed.supertrend);
    return {
      ema9: last(computed.ema9)?.value,
      ema20: last(computed.ema20)?.value,
      ema50: last(computed.ema50)?.value,
      ema200: last(computed.ema200)?.value,
      sma20: last(computed.sma20)?.value,
      sma50: last(computed.sma50)?.value,
      vwap: last(computed.vwap)?.value,
      supertrend: stLast?.value,
      supertrendDir: stLast?.trend,
      rsi: last(computed.rsi)?.value,
      macd: last(computed.macd.macd)?.value,
    };
  }, [computed]);

  const notifyRedraw = useCallback(() => {
    redrawSubsRef.current.forEach((fn) => {
      try {
        fn();
      } catch {
        /* ignore subscriber error */
      }
    });
  }, []);

  // Coordinate projection bridge for ChartDrawingLayer
  const projectApiRef = useRef({
    pointToScreen: () => null,
    screenToPoint: () => null,
    getPlotSize: () => ({ width: 0, height: 0 }),
    subscribeRedraw: (fn) => {
      redrawSubsRef.current.add(fn);
      return () => redrawSubsRef.current.delete(fn);
    },
  });

  useEffect(() => {
    projectApiRef.current.pointToScreen = (pt) => {
      const chart = chartRef.current;
      const refs = seriesRefs.current;
      const mainSeries =
        modeRef.current === "area" ? refs.areaSeries : refs.candleSeries;
      if (!chart || !mainSeries || !pt) return null;
      const price = Number(pt.price);
      const time = Number(pt.time);
      if (!Number.isFinite(price) || !Number.isFinite(time)) return null;
      const y = mainSeries.priceToCoordinate(price);
      let x = chart.timeScale().timeToCoordinate(time);
      if (x == null) {
        const curBars = barsRef.current;
        if (curBars.length >= 2) {
          const step = Math.max(
            1,
            Math.abs(curBars[curBars.length - 1].time - curBars[curBars.length - 2].time),
          );
          const lastBar = curBars[curBars.length - 1];
          const firstBar = curBars[0];
          if (time > lastBar.time) {
            const logical = curBars.length - 1 + (time - lastBar.time) / step;
            x = chart.timeScale().logicalToCoordinate(logical);
          } else if (time < firstBar.time) {
            const logical = (time - firstBar.time) / step;
            x = chart.timeScale().logicalToCoordinate(logical);
          } else {
            // Find closest bar
            let lo = 0;
            let hi = curBars.length - 1;
            while (lo < hi) {
              const mid = (lo + hi) >> 1;
              if (curBars[mid].time < time) lo = mid + 1;
              else hi = mid;
            }
            x = chart.timeScale().logicalToCoordinate(lo);
          }
        }
      }
      if (x == null || y == null) return null;
      return { x, y };
    };

    projectApiRef.current.screenToPoint = (x, y) => {
      const chart = chartRef.current;
      const refs = seriesRefs.current;
      const mainSeries =
        modeRef.current === "area" ? refs.areaSeries : refs.candleSeries;
      const curBars = barsRef.current;
      if (!chart || !mainSeries || !curBars.length) return null;
      const price = mainSeries.coordinateToPrice(y);
      if (!Number.isFinite(price)) return null;
      let t = chart.timeScale().coordinateToTime(x);
      if (t == null) {
        const logical = chart.timeScale().coordinateToLogical(x);
        if (logical != null && Number.isFinite(logical)) {
          const step =
            curBars.length >= 2
              ? Math.max(
                  1,
                  Math.abs(
                    curBars[curBars.length - 1].time -
                      curBars[curBars.length - 2].time,
                  ),
                )
              : 300;
          const idx = Math.round(logical);
          if (idx >= 0 && idx < curBars.length) {
            t = curBars[idx].time;
          } else if (idx >= curBars.length) {
            t =
              curBars[curBars.length - 1].time +
              (idx - (curBars.length - 1)) * step;
          } else {
            t = curBars[0].time + idx * step;
          }
        }
      }
      if (t == null || !Number.isFinite(Number(t))) return null;
      return { time: Number(t), price: +Number(price).toFixed(2) };
    };

    projectApiRef.current.getPlotSize = () => {
      const el = containerRef.current;
      return {
        width: el?.clientWidth || 0,
        height: el?.clientHeight || 0,
      };
    };
  }, []);

  const [isPannedBack, setIsPannedBack] = useState(false);

  const registerHoverHandler = useMemo(
    () => (fn) => {
      hoverSubRef.current = fn;
      return () => {
        if (hoverSubRef.current === fn) hoverSubRef.current = null;
      };
    },
    [],
  );

  const registerLiveHandler = useMemo(
    () => (fn) => {
      liveSubRef.current = fn;
      return () => {
        if (liveSubRef.current === fn) liveSubRef.current = null;
      };
    },
    [],
  );

  const scrollToLatest = () => {
    const chart = chartRef.current;
    const total = barsCountRef.current;
    if (!chart || !total) return;
    try {
      chart.timeScale().setVisibleLogicalRange({
        from: Math.max(-2, total - 60),
        to: total + 12,
      });
      setIsPannedBack(false);
    } catch {
      /* chart disposed */
    }
  };

  // Extra pixel allowance when oscillators are open (only for fixed-height charts)
  const oscExtraH =
    !fillContainer && (hasRsi || hasMacd)
      ? (hasRsi ? 92 : 0) + (hasMacd ? 96 : 0)
      : 0;
  const effectiveHeight = fillContainer
    ? undefined
    : Math.max(200, (Number(height) || 360) + oscExtraH);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof window === "undefined") return;

    // Guard for test environments (e.g. jsdom without canvas getContext)
    if (
      typeof navigator !== "undefined" &&
      /jsdom/i.test(navigator.userAgent || "")
    ) {
      return;
    }
    try {
      const testCanvas = document.createElement("canvas");
      if (!testCanvas.getContext || !testCanvas.getContext("2d")) return;
    } catch {
      return;
    }

    const numericHeight = effectiveHeight || 360;
    const initW = Math.max(el.clientWidth || 0, 260);
    const initH = fillContainer
      ? Math.max(el.clientHeight || 0, 260)
      : numericHeight;
    lastMeasuredWidthRef.current = initW;

    const chart = createChart(el, {
      width: initW,
      height: initH,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: isLight ? "#475569" : "#9aa5b4",
        fontFamily: '"IBM Plex Mono", monospace',
        fontSize: 11.5,
        attributionLogo: false,
      },
      grid: {
        vertLines: {
          color: isLight
            ? "rgba(15, 28, 21, 0.06)"
            : "rgba(148, 163, 184, 0.07)",
        },
        horzLines: {
          color: isLight
            ? "rgba(15, 28, 21, 0.06)"
            : "rgba(148, 163, 184, 0.07)",
        },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isLight
            ? "rgba(26, 122, 74, 0.55)"
            : "rgba(41, 211, 154, 0.48)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isLight ? "#1a7a4a" : "#141922",
        },
        horzLine: {
          color: isLight
            ? "rgba(26, 122, 74, 0.55)"
            : "rgba(41, 211, 154, 0.48)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: isLight ? "#1a7a4a" : "#141922",
        },
      },
      rightPriceScale: {
        borderColor: isLight
          ? "rgba(196, 209, 202, 0.85)"
          : "rgba(43, 51, 64, 0.85)",
        scaleMargins: { top: 0.08, bottom: 0.16 },
      },
      timeScale: {
        borderColor: isLight
          ? "rgba(196, 209, 202, 0.85)"
          : "rgba(43, 51, 64, 0.85)",
        timeVisible: true,
        secondsVisible: false,
        tickMarkFormatter: (time, tickMarkType) =>
          formatIstTick(time, tickMarkType),
        ...TV_TIME_SCALE_DEFAULTS,
      },
      localization: {
        timeFormatter: (time) => formatIstTime(time),
        priceFormatter: (price) => formatPrice(price, 2),
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
    });

    const upHex = TV_CHART_COLORS.up;
    const downHex = TV_CHART_COLORS.down;
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: upHex,
      downColor: downHex,
      borderUpColor: upHex,
      borderDownColor: downHex,
      wickUpColor: upHex,
      wickDownColor: downHex,
    });

    const areaSeries = chart.addSeries(AreaSeries, {
      lineColor: upHex,
      topColor: TV_CHART_COLORS.areaTop,
      bottomColor: TV_CHART_COLORS.areaBottom,
      lineWidth: 2,
      visible: false,
      lastValueVisible: false,
      priceLineVisible: false,
    });

    const mkOverlayLine = (color, opts = {}) =>
      chart.addSeries(LineSeries, {
        color,
        lineWidth: opts.lineWidth || 1.5,
        lineStyle: opts.lineStyle ?? LineStyle.Solid,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
        visible: false,
      });

    const ema9Series = mkOverlayLine("#38bdf8");
    const emaSeries = mkOverlayLine("#f59e0b");
    const ema50Series = mkOverlayLine("#a855f7");
    const ema200Series = mkOverlayLine("#ec4899");
    const sma20Series = mkOverlayLine("#14b8a6", {
      lineStyle: LineStyle.Dashed,
    });
    const sma50Series = mkOverlayLine("#f97316", {
      lineStyle: LineStyle.Dashed,
    });
    const vwapSeries = mkOverlayLine("#eab308", { lineWidth: 1.8 });
    const bbUpperSeries = mkOverlayLine("#60a5fa", { lineWidth: 1 });
    const bbMidSeries = mkOverlayLine("rgba(96,165,250,0.65)", {
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
    });
    const bbLowerSeries = mkOverlayLine("#60a5fa", { lineWidth: 1 });
    const stSeries = mkOverlayLine("#089981", { lineWidth: 2 });

    // Oscillator sub-panes using lightweight-charts v5 native panes
    let nextPane = 1;
    let rsiSeries = null;
    let macdHistSeries = null;
    let macdLineSeries = null;
    let macdSigSeries = null;

    if (hasRsi) {
      const rsiPane = nextPane++;
      rsiSeries = chart.addSeries(
        LineSeries,
        {
          color: "#c084fc",
          lineWidth: 1.6,
          priceLineVisible: false,
          lastValueVisible: true,
          title: "RSI",
        },
        rsiPane,
      );
      try {
        rsiSeries.createPriceLine({
          price: 70,
          color: "rgba(242, 54, 69, 0.55)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "OB",
        });
        rsiSeries.createPriceLine({
          price: 30,
          color: "rgba(8, 153, 129, 0.55)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "OS",
        });
      } catch {
        /* ignore */
      }
    }

    if (hasMacd) {
      const macdPane = nextPane++;
      macdHistSeries = chart.addSeries(
        HistogramSeries,
        {
          priceLineVisible: false,
          lastValueVisible: false,
        },
        macdPane,
      );
      macdLineSeries = chart.addSeries(
        LineSeries,
        {
          color: "#38bdf8",
          lineWidth: 1.5,
          priceLineVisible: false,
          lastValueVisible: true,
          title: "MACD",
        },
        macdPane,
      );
      macdSigSeries = chart.addSeries(
        LineSeries,
        {
          color: "#f59e0b",
          lineWidth: 1.2,
          priceLineVisible: false,
          lastValueVisible: false,
          title: "Sig",
        },
        macdPane,
      );
    }

    // Balance pane heights nicely
    try {
      const panes = chart.panes?.() || [];
      if (panes.length > 1) {
        const oscCount = panes.length - 1;
        panes[0].setStretchFactor?.(oscCount === 2 ? 0.56 : 0.72);
        for (let i = 1; i < panes.length; i++) {
          panes[i].setStretchFactor?.(oscCount === 2 ? 0.22 : 0.28);
        }
      }
    } catch {
      /* ignore pane factor error */
    }

    chartRef.current = chart;
    seriesRefs.current = {
      volSeries,
      candleSeries,
      areaSeries,
      ema9Series,
      emaSeries,
      ema50Series,
      ema200Series,
      sma20Series,
      sma50Series,
      vwapSeries,
      bbUpperSeries,
      bbMidSeries,
      bbLowerSeries,
      stSeries,
      rsiSeries,
      macdHistSeries,
      macdLineSeries,
      macdSigSeries,
    };
    prevCloseLineRef.current = null;
    prevCloseSeriesRef.current = null;
    fittedKeyRef.current = "";
    renderedStateRef.current = {
      symbol: "",
      timeframe: "",
      mode: "",
      indicatorsKey: "",
      isLight: null,
      count: 0,
      firstTime: 0,
      lastTime: 0,
      prevCloseKey: "",
    };

    const syncDimensions = (w, h) => {
      if (w <= 0) return;
      const targetH = fillContainer ? Math.max(h, 240) : numericHeight;
      chart.resize(w, targetH);
      lastMeasuredWidthRef.current = w;
      notifyRedraw();
    };

    const rafInit = requestAnimationFrame(() => {
      if (el.clientWidth > 0) {
        syncDimensions(Math.floor(el.clientWidth), Math.floor(el.clientHeight));
      }
    });

    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const entry = entries[entries.length - 1];
            if (!entry) return;
            const w = Math.floor(entry.contentRect.width);
            const h = Math.floor(entry.contentRect.height);
            syncDimensions(w, h);
          })
        : null;
    if (ro) ro.observe(el);

    return () => {
      cancelAnimationFrame(rafInit);
      if (ro) ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRefs.current = {};
      prevCloseLineRef.current = null;
      prevCloseSeriesRef.current = null;
    };
  }, [effectiveHeight, fillContainer, isLight, hasRsi, hasMacd, notifyRedraw]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    try {
      chart.applyOptions({ layout: { fontSize: compact ? 10.5 : 11.5 } });
    } catch {
      /* chart disposed */
    }
  }, [compact]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    let rafRedraw = 0;
    const scheduleRedraw = () => {
      if (rafRedraw) return;
      rafRedraw = requestAnimationFrame(() => {
        rafRedraw = 0;
        notifyRedraw();
      });
    };
    const handler = (param) => {
      if (!param || !param.time) {
        hoverSubRef.current?.(null);
        return;
      }
      const match = barByTimeRef.current.get(Number(param.time));
      hoverSubRef.current?.(match || null);
    };
    const rangeHandler = (range) => {
      if (!range || !barsCountRef.current) {
        setIsPannedBack(false);
        return;
      }
      setIsPannedBack(range.to < barsCountRef.current - 1);
      scheduleRedraw();
    };
    chart.subscribeCrosshairMove(handler);
    chart.timeScale().subscribeVisibleLogicalRangeChange(rangeHandler);
    return () => {
      cancelAnimationFrame(rafRedraw);
      try {
        chart.unsubscribeCrosshairMove(handler);
        chart.timeScale().unsubscribeVisibleLogicalRangeChange(rangeHandler);
      } catch {
        /* chart disposed */
      }
    };
  }, [effectiveHeight, fillContainer, isLight, hasRsi, hasMacd, notifyRedraw]);

  useEffect(() => {
    liveTailStateRef.current = {
      lastBar: null,
      prevEma: null,
      lastEma: null,
    };
    simulatedBarRef.current = false;
  }, [symbol, timeframe]);

  useEffect(() => {
    const chart = chartRef.current;
    const refs = seriesRefs.current;
    if (!chart || !refs.candleSeries || !refs.areaSeries || !bars.length) {
      return;
    }

    const isArea = mode === "area";
    const prev = renderedStateRef.current;
    const firstTime = bars[0].time;
    const lastBar = bars[bars.length - 1];
    const lastTime = lastBar.time;
    const prevEmaVal =
      ema20.length >= 2 ? ema20[ema20.length - 2].value : null;
    const lastEmaVal = ema20.length ? ema20[ema20.length - 1].value : null;

    liveTailStateRef.current = {
      lastBar: { ...lastBar },
      prevEma: prevEmaVal,
      lastEma: lastEmaVal,
    };

    const canIncrementalUpdate =
      prev.symbol === symbol &&
      prev.timeframe === timeframe &&
      prev.mode === mode &&
      prev.indicatorsKey === indicatorsKey &&
      prev.isLight === isLight &&
      prev.count === bars.length &&
      prev.firstTime === firstTime &&
      prev.lastTime === lastTime;

    if (prev.mode !== mode) {
      refs.candleSeries.applyOptions({
        visible: !isArea,
        lastValueVisible: !isArea,
        priceLineVisible: !isArea,
      });
      refs.areaSeries.applyOptions({
        visible: isArea,
        lastValueVisible: isArea,
        priceLineVisible: isArea,
      });
    }

    if (canIncrementalUpdate) {
      if (isArea) {
        refs.areaSeries.update({ time: lastBar.time, value: lastBar.close });
      } else {
        refs.candleSeries.update({
          time: lastBar.time,
          open: lastBar.open,
          high: lastBar.high,
          low: lastBar.low,
          close: lastBar.close,
        });
      }
      if (showVolume) {
        refs.volSeries.update({
          time: lastBar.time,
          value: lastBar.volume || 0,
          color:
            lastBar.close >= lastBar.open
              ? TV_CHART_COLORS.volUp
              : TV_CHART_COLORS.volDown,
        });
      }
      if (effectiveShowEma && ema20.length) {
        refs.emaSeries.update(ema20[ema20.length - 1]);
      }
      if (activeIndicators.ema9 && computed.ema9.length)
        refs.ema9Series.update(computed.ema9[computed.ema9.length - 1]);
      if (activeIndicators.ema50 && computed.ema50.length)
        refs.ema50Series.update(computed.ema50[computed.ema50.length - 1]);
      if (activeIndicators.ema200 && computed.ema200.length)
        refs.ema200Series.update(computed.ema200[computed.ema200.length - 1]);
      if (activeIndicators.sma20 && computed.sma20.length)
        refs.sma20Series.update(computed.sma20[computed.sma20.length - 1]);
      if (activeIndicators.sma50 && computed.sma50.length)
        refs.sma50Series.update(computed.sma50[computed.sma50.length - 1]);
      if (activeIndicators.vwap && computed.vwap.length)
        refs.vwapSeries.update(computed.vwap[computed.vwap.length - 1]);
      if (activeIndicators.bb && computed.bb.upper.length) {
        refs.bbUpperSeries.update(
          computed.bb.upper[computed.bb.upper.length - 1],
        );
        refs.bbMidSeries.update(
          computed.bb.middle[computed.bb.middle.length - 1],
        );
        refs.bbLowerSeries.update(
          computed.bb.lower[computed.bb.lower.length - 1],
        );
      }
      if (activeIndicators.supertrend && computed.supertrend.length) {
        const pt = computed.supertrend[computed.supertrend.length - 1];
        refs.stSeries.update({
          time: pt.time,
          value: pt.value,
          color: pt.color,
        });
      }
      if (refs.rsiSeries && computed.rsi.length) {
        refs.rsiSeries.update(computed.rsi[computed.rsi.length - 1]);
      }
      if (refs.macdHistSeries && computed.macd.histogram.length) {
        refs.macdHistSeries.update(
          computed.macd.histogram[computed.macd.histogram.length - 1],
        );
        refs.macdLineSeries.update(
          computed.macd.macd[computed.macd.macd.length - 1],
        );
        refs.macdSigSeries.update(
          computed.macd.signal[computed.macd.signal.length - 1],
        );
      }
    } else {
      // Clear the inactive series so stale timestamps never linger and create blank gaps.
      if (isArea) {
        refs.candleSeries.setData([]);
        refs.areaSeries.setData(
          bars.map((b) => ({ time: b.time, value: b.close })),
        );
      } else {
        refs.areaSeries.setData([]);
        refs.candleSeries.setData(
          bars.map((b) => ({
            time: b.time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
          })),
        );
      }

      refs.volSeries.applyOptions({ visible: showVolume });
      refs.volSeries.setData(
        showVolume
          ? bars.map((b) => ({
              time: b.time,
              value: b.volume || 0,
              color:
                b.close >= b.open
                  ? TV_CHART_COLORS.volUp
                  : TV_CHART_COLORS.volDown,
            }))
          : [],
      );

      const syncOverlay = (series, visible, data) => {
        if (!series) return;
        series.applyOptions({ visible: Boolean(visible) });
        series.setData(visible ? data : []);
      };

      syncOverlay(refs.ema9Series, activeIndicators.ema9, computed.ema9);
      syncOverlay(refs.emaSeries, effectiveShowEma, ema20);
      syncOverlay(refs.ema50Series, activeIndicators.ema50, computed.ema50);
      syncOverlay(refs.ema200Series, activeIndicators.ema200, computed.ema200);
      syncOverlay(refs.sma20Series, activeIndicators.sma20, computed.sma20);
      syncOverlay(refs.sma50Series, activeIndicators.sma50, computed.sma50);
      syncOverlay(refs.vwapSeries, activeIndicators.vwap, computed.vwap);
      syncOverlay(refs.bbUpperSeries, activeIndicators.bb, computed.bb.upper);
      syncOverlay(refs.bbMidSeries, activeIndicators.bb, computed.bb.middle);
      syncOverlay(refs.bbLowerSeries, activeIndicators.bb, computed.bb.lower);
      syncOverlay(
        refs.stSeries,
        activeIndicators.supertrend,
        computed.supertrend.map((pt) => ({
          time: pt.time,
          value: pt.value,
          color: pt.color,
        })),
      );

      if (refs.rsiSeries) {
        refs.rsiSeries.setData(computed.rsi);
      }
      if (refs.macdHistSeries) {
        refs.macdHistSeries.setData(computed.macd.histogram);
        refs.macdLineSeries.setData(computed.macd.macd);
        refs.macdSigSeries.setData(computed.macd.signal);
      }
    }

    const pcVal = Number(prevClose);
    const priceMin = bars.reduce(
      (min, b) => (b.low < min ? b.low : min),
      bars[0].low,
    );
    const priceMax = bars.reduce(
      (max, b) => (b.high > max ? b.high : max),
      bars[0].high,
    );
    const isOption = isOptionChartSymbol(symbol);
    const prevCloseInRange =
      Number.isFinite(pcVal) &&
      pcVal > 0 &&
      pcVal >= priceMin * (isOption ? 0.35 : 0.75) &&
      pcVal <= priceMax * (isOption ? 2.5 : 1.25);
    const nextPrevCloseKey = prevCloseInRange
      ? `${isArea ? "area" : "candle"}:${pcVal}`
      : "";
    if (prev.prevCloseKey !== nextPrevCloseKey) {
      if (prevCloseLineRef.current && prevCloseSeriesRef.current) {
        try {
          prevCloseSeriesRef.current.removePriceLine(prevCloseLineRef.current);
        } catch {
          /* ignore */
        }
        prevCloseLineRef.current = null;
        prevCloseSeriesRef.current = null;
      }
      const targetSeries = isArea ? refs.areaSeries : refs.candleSeries;
      if (nextPrevCloseKey) {
        try {
          prevCloseLineRef.current = targetSeries.createPriceLine({
            price: pcVal,
            color: isLight
              ? "rgba(75, 93, 83, 0.45)"
              : "rgba(148, 163, 184, 0.5)",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "Prev close",
          });
          prevCloseSeriesRef.current = targetSeries;
        } catch {
          /* ignore */
        }
      }
    }

    renderedStateRef.current = {
      symbol,
      timeframe,
      mode,
      indicatorsKey,
      isLight,
      count: bars.length,
      firstTime,
      lastTime,
      prevCloseKey: nextPrevCloseKey,
    };

    const recentGaps = [];
    for (let i = Math.max(1, bars.length - 12); i < bars.length; i++) {
      const gap = Math.abs(bars[i].time - bars[i - 1].time);
      if (Number.isFinite(gap) && gap > 0) recentGaps.push(gap);
    }
    recentGaps.sort((a, b) => a - b);
    const barStep = recentGaps.length
      ? recentGaps[Math.floor(recentGaps.length / 2)]
      : 300;
    const hasBarsBucket = bars.length >= 5 ? "ready" : "tiny";
    const fitKey = `${symbol}:${timeframe || barStep}:${mode}:${hasBarsBucket}`;
    if (fittedKeyRef.current !== fitKey) {
      fittedKeyRef.current = fitKey;
      requestAnimationFrame(() => {
        try {
          const total = bars.length;
          chart.timeScale().setVisibleLogicalRange(
            total < 15
              ? { from: -1, to: Math.max(total + 3, 12) }
              : {
                  from: Math.max(-2, total - (compact ? 42 : 60)),
                  to: total + (compact ? 8 : 12),
                },
          );
          setIsPannedBack(false);
          notifyRedraw();
        } catch {
          /* ignore */
        }
      });
    } else {
      requestAnimationFrame(notifyRedraw);
    }
  }, [
    bars,
    computed,
    ema20,
    mode,
    effectiveShowEma,
    activeIndicators,
    indicatorsKey,
    showVolume,
    symbol,
    timeframe,
    prevClose,
    isLight,
    compact,
    effectiveHeight,
    fillContainer,
    hasRsi,
    hasMacd,
    notifyRedraw,
  ]);

  useEffect(() => {
    if (
      !symbol ||
      !bars.length ||
      renderedStateRef.current.symbol !== symbol ||
      renderedStateRef.current.timeframe !== timeframe ||
      String(quote?.symbol || "").toUpperCase() !== String(symbol).toUpperCase()
    )
      return;
    const k = 2 / (20 + 1);
    const tail = liveTailStateRef.current;
    const cur = tail.lastBar;
    if (!cur || !Number.isFinite(Number(cur.close)) || Number(cur.close) <= 0) {
      return;
    }
    const price = Number(quote.ltp);
    const closeNum = Number(cur.close);
    const isOpt = isOptionChartSymbol(symbol);
    const maxPctJump = closeNum < 1 ? 0.01 : 0.05;
    const maxAbsJump = closeNum < 1 ? 0.05 : Infinity;
    const simulated =
      quote.marketStatus === "LIVE" &&
      quote.tickLive &&
      Number.isFinite(price) &&
      price > 0 &&
      Math.abs(price / closeNum - 1) <= maxPctJump &&
      Math.abs(price - closeNum) <= maxAbsJump;
    const updated = simulated
      ? {
          ...cur,
          high: Math.max(cur.high, price),
          low: Math.min(cur.low, price),
          close: price,
        }
      : applyLiveQuoteToCandle(cur, quote, timeframe) ||
        (simulatedBarRef.current ? cur : null);
    if (!updated) return;
    simulatedBarRef.current = Boolean(simulated);
    if (!simulated) tail.lastBar = updated;

    const rawPrevEma = Number(tail.prevEma);
    const maxEmaGap = isOpt ? 0.15 : 0.05;
    const hasValidPrevEma =
      Number.isFinite(rawPrevEma) &&
      rawPrevEma > 0 &&
      Math.abs(updated.close / rawPrevEma - 1) <= maxEmaGap;
    const nextEma = hasValidPrevEma
      ? +(updated.close * k + rawPrevEma * (1 - k)).toFixed(2)
      : null;
    if (!simulated && nextEma !== null) tail.lastEma = nextEma;

    if (!simulated) {
      const existing = barByTimeRef.current.get(updated.time);
      barByTimeRef.current.set(updated.time, {
        ...(existing || {}),
        ...updated,
        ema: nextEma !== null ? nextEma : existing?.ema,
      });
    }
    liveSubRef.current?.({ bar: updated, ema: nextEma });

    const refs = seriesRefs.current;
    if (!refs.candleSeries || !refs.areaSeries || !refs.volSeries) return;
    if (
      !Number.isFinite(updated.time) ||
      (cur && Number.isFinite(cur.time) && updated.time < cur.time)
    ) {
      return;
    }

    try {
      if (modeRef.current === "area") {
        refs.areaSeries.update({ time: updated.time, value: updated.close });
      } else {
        refs.candleSeries.update({
          time: updated.time,
          open: updated.open,
          high: updated.high,
          low: updated.low,
          close: updated.close,
        });
      }
      if (showVolume) {
        refs.volSeries.update({
          time: updated.time,
          value: updated.volume,
          color:
            updated.close >= updated.open
              ? TV_CHART_COLORS.volUp
              : TV_CHART_COLORS.volDown,
        });
      }
      if (showEmaRef.current && refs.emaSeries && nextEma !== null) {
        refs.emaSeries.update({ time: updated.time, value: nextEma });
      }
    } catch {
      /* ignore disposed series */
    }
  }, [symbol, timeframe, quote, bars, showVolume]);

  const baseLastBar = bars.length ? bars[bars.length - 1] : null;
  const baseLastEma = ema20.length ? ema20[ema20.length - 1]?.value : undefined;

  return (
    <div
      className={`relative select-none ${fillContainer ? "flex flex-col flex-1 h-full min-h-0" : ""}`}
      data-refreshing={refreshing ? "true" : undefined}
    >
      <ChartOhlcBar
        baseLastBar={baseLastBar}
        baseLastEma={baseLastEma}
        baseIndicatorReadouts={baseIndicatorReadouts}
        indicators={activeIndicators}
        onToggleIndicator={handleToggleIndicator}
        onResetIndicators={handleResetIndicators}
        showIndicatorMenu={showIndicatorMenu}
        compact={compact}
        symbol={symbol}
        isLive={quote?.marketStatus === "LIVE"}
        registerHoverHandler={registerHoverHandler}
        registerLiveHandler={registerLiveHandler}
      />

      <div
        className={`relative w-full rounded-xl overflow-hidden border border-[var(--border)]/60 bg-[var(--bg)]/35 ${
          fillContainer ? "flex-1 min-h-[260px]" : ""
        }`}
        style={fillContainer ? undefined : { height: effectiveHeight }}
      >
        <div
          ref={containerRef}
          className="w-full h-full"
          role="img"
          aria-label="TradingView interactive candlestick chart"
          data-testid="tradingview-chart"
        />

        {showDrawingTools && bars.length > 0 && (
          <ChartDrawingLayer
            symbol={symbol}
            projectApiRef={projectApiRef}
            compact={compact}
            isLight={isLight}
          />
        )}

        {/* Subtle TradingView TV watermark badge */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 bottom-7 z-10 inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-[10px] font-display font-bold tracking-tight bg-[var(--bg-2)]/80 text-[var(--muted)] border border-[var(--border)]/60"
        >
          TV
        </div>

        {isPannedBack && (
          <button
            type="button"
            onClick={scrollToLatest}
            data-testid="chart-scroll-latest"
            title="Jump back to latest live candle"
            className="absolute right-16 bottom-8 z-20 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-mono font-semibold bg-[var(--bg-2)]/95 text-[#089981] border border-[#089981]/50 shadow-lg hover:bg-[#089981] hover:text-white transition-colors cursor-pointer"
          >
            Latest →
          </button>
        )}

        {!bars.length && (
          <div className="candle-skeleton absolute inset-0 z-20 flex flex-col items-center justify-center gap-2">
            <div className="text-xs font-mono text-[var(--muted-2)]">
              {loading
                ? "Loading TradingView NSE/BSE feed…"
                : "No candle bars available."}
            </div>
            {!loading && typeof onRetry === "function" && (
              <button
                type="button"
                onClick={onRetry}
                className="btn-ghost rounded-lg px-3 py-1 text-[11px] font-mono"
              >
                Retry chart
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
