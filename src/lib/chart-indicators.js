// Browser-safe technical indicator calculations for CandleChart.

export const INDICATORS_STORAGE_KEY = "indifunded.chart_indicators.v1";

export const INDICATOR_DEFS = [
  {
    id: "ema9",
    label: "EMA 9",
    shortLabel: "EMA9",
    desc: "Fast exponential moving average",
    color: "#38bdf8",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "ema20",
    label: "EMA 20",
    shortLabel: "EMA20",
    desc: "Short-term exponential moving average",
    color: "#f59e0b",
    group: "overlay",
    defaultOn: true,
  },
  {
    id: "ema50",
    label: "EMA 50",
    shortLabel: "EMA50",
    desc: "Medium-term exponential moving average",
    color: "#a855f7",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "ema200",
    label: "EMA 200",
    shortLabel: "EMA200",
    desc: "Long-term trend exponential average",
    color: "#ec4899",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "sma20",
    label: "SMA 20",
    shortLabel: "SMA20",
    desc: "20-period simple moving average",
    color: "#14b8a6",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "sma50",
    label: "SMA 50",
    shortLabel: "SMA50",
    desc: "50-period simple moving average",
    color: "#f97316",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "vwap",
    label: "VWAP",
    shortLabel: "VWAP",
    desc: "Session volume-weighted average price",
    color: "#eab308",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "bb",
    label: "Bollinger Bands (20, 2)",
    shortLabel: "BB",
    desc: "Volatility bands around SMA 20",
    color: "#60a5fa",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "supertrend",
    label: "Supertrend (10, 3)",
    shortLabel: "ST",
    desc: "ATR-based trend trailing line",
    color: "#089981",
    group: "overlay",
    defaultOn: false,
  },
  {
    id: "volume",
    label: "Volume",
    shortLabel: "VOL",
    desc: "Bar trading volume histogram",
    color: "#64748b",
    group: "overlay",
    defaultOn: true,
  },
  {
    id: "rsi",
    label: "RSI (14)",
    shortLabel: "RSI",
    desc: "Relative Strength Index (70 / 30)",
    color: "#c084fc",
    group: "oscillator",
    defaultOn: false,
  },
  {
    id: "macd",
    label: "MACD (12, 26, 9)",
    shortLabel: "MACD",
    desc: "Moving Average Convergence Divergence",
    color: "#38bdf8",
    group: "oscillator",
    defaultOn: false,
  },
];

export const DEFAULT_INDICATORS = Object.fromEntries(
  INDICATOR_DEFS.map((d) => [d.id, d.defaultOn]),
);

export function loadSavedIndicators(fallbackShowEma = true) {
  const base = { ...DEFAULT_INDICATORS, ema20: Boolean(fallbackShowEma) };
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(INDICATORS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return base;
    const next = { ...base };
    for (const def of INDICATOR_DEFS) {
      if (typeof parsed[def.id] === "boolean") {
        next[def.id] = parsed[def.id];
      }
    }
    return next;
  } catch {
    return base;
  }
}

export function saveIndicators(indicators) {
  if (typeof window === "undefined" || !indicators) return;
  try {
    window.localStorage.setItem(
      INDICATORS_STORAGE_KEY,
      JSON.stringify(indicators),
    );
  } catch {
    /* storage full or unavailable */
  }
}

function round2(v) {
  return Number.isFinite(v) ? +v.toFixed(2) : 0;
}

function istDateKey(unixSec) {
  try {
    // IST = UTC + 5h30m (19800s); fast deterministic bucket without locale overhead
    const sec = Number(unixSec);
    if (!Number.isFinite(sec)) return "0";
    return String(Math.floor((sec + 19800) / 86400));
  } catch {
    return "0";
  }
}

export function calcEMA(bars, period = 20) {
  if (!Array.isArray(bars) || !bars.length) return [];
  const p = Math.max(1, Math.floor(Number(period) || 20));
  const k = 2 / (p + 1);
  const out = [];
  let prev = Number(bars[0].close);
  if (!Number.isFinite(prev)) return [];
  for (let i = 0; i < bars.length; i++) {
    const c = Number(bars[i].close);
    if (!Number.isFinite(c)) continue;
    prev = i === 0 ? c : c * k + prev * (1 - k);
    out.push({ time: bars[i].time, value: round2(prev) });
  }
  return out;
}

export function calcSMA(bars, period = 20) {
  if (!Array.isArray(bars) || !bars.length) return [];
  const p = Math.max(1, Math.floor(Number(period) || 20));
  if (bars.length < p) return [];
  const out = [];
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    const c = Number(bars[i].close);
    sum += c;
    if (i >= p) {
      sum -= Number(bars[i - p].close);
    }
    if (i >= p - 1) {
      out.push({ time: bars[i].time, value: round2(sum / p) });
    }
  }
  return out;
}

export function calcVWAP(bars) {
  if (!Array.isArray(bars) || !bars.length) return [];
  const out = [];
  let curDay = null;
  let cumPV = 0;
  let cumVol = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const day = istDateKey(b.time);
    if (day !== curDay) {
      curDay = day;
      cumPV = 0;
      cumVol = 0;
    }
    const tp = (Number(b.high) + Number(b.low) + Number(b.close)) / 3;
    const rawVol = Number(b.volume);
    const vol = Number.isFinite(rawVol) && rawVol > 0 ? rawVol : 1;
    cumPV += tp * vol;
    cumVol += vol;
    out.push({ time: b.time, value: round2(cumPV / cumVol) });
  }
  return out;
}

export function calcBollingerBands(bars, period = 20, mult = 2) {
  if (!Array.isArray(bars) || bars.length < period) {
    return { upper: [], middle: [], lower: [] };
  }
  const p = Math.max(2, Math.floor(Number(period) || 20));
  const m = Number(mult) || 2;
  const upper = [];
  const middle = [];
  const lower = [];
  for (let i = p - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - p + 1; j <= i; j++) sum += Number(bars[j].close);
    const mean = sum / p;
    let sq = 0;
    for (let j = i - p + 1; j <= i; j++) {
      const diff = Number(bars[j].close) - mean;
      sq += diff * diff;
    }
    const std = Math.sqrt(sq / p);
    const t = bars[i].time;
    middle.push({ time: t, value: round2(mean) });
    upper.push({ time: t, value: round2(mean + m * std) });
    lower.push({ time: t, value: round2(mean - m * std) });
  }
  return { upper, middle, lower };
}

export function calcSupertrend(bars, period = 10, mult = 3) {
  if (!Array.isArray(bars) || bars.length < period + 1) return [];
  const p = Math.max(2, Math.floor(Number(period) || 10));
  const m = Number(mult) || 3;
  const trs = new Array(bars.length).fill(0);
  for (let i = 0; i < bars.length; i++) {
    const h = Number(bars[i].high);
    const l = Number(bars[i].low);
    if (i === 0) {
      trs[i] = h - l;
    } else {
      const pc = Number(bars[i - 1].close);
      trs[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    }
  }

  let atr = 0;
  for (let i = 0; i < p; i++) atr += trs[i];
  atr /= p;

  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevTrend = 1; // 1 = up (green), -1 = down (red)
  const out = [];

  for (let i = p; i < bars.length; i++) {
    atr = (atr * (p - 1) + trs[i]) / p;
    const h = Number(bars[i].high);
    const l = Number(bars[i].low);
    const c = Number(bars[i].close);
    const pc = Number(bars[i - 1].close);
    const hl2 = (h + l) / 2;
    const basicUpper = hl2 + m * atr;
    const basicLower = hl2 - m * atr;

    const finalUpper =
      i === p || basicUpper < prevFinalUpper || pc > prevFinalUpper
        ? basicUpper
        : prevFinalUpper;
    const finalLower =
      i === p || basicLower > prevFinalLower || pc < prevFinalLower
        ? basicLower
        : prevFinalLower;

    let trend = prevTrend;
    if (i === p) {
      trend = c >= hl2 ? 1 : -1;
    } else if (prevTrend === -1 && c > prevFinalUpper) {
      trend = 1;
    } else if (prevTrend === 1 && c < prevFinalLower) {
      trend = -1;
    }

    const val = trend === 1 ? finalLower : finalUpper;
    out.push({
      time: bars[i].time,
      value: round2(val),
      trend,
      color: trend === 1 ? "#089981" : "#F23645",
    });

    prevFinalUpper = finalUpper;
    prevFinalLower = finalLower;
    prevTrend = trend;
  }

  return out;
}

export function calcRSI(bars, period = 14) {
  if (!Array.isArray(bars) || bars.length <= period) return [];
  const p = Math.max(2, Math.floor(Number(period) || 14));
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= p; i++) {
    const diff = Number(bars[i].close) - Number(bars[i - 1].close);
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / p;
  let avgLoss = lossSum / p;
  const out = [];
  const toRsi = (g, l) => {
    if (l === 0) return g === 0 ? 50 : 100;
    const rs = g / l;
    return round2(100 - 100 / (1 + rs));
  };
  out.push({ time: bars[p].time, value: toRsi(avgGain, avgLoss) });
  for (let i = p + 1; i < bars.length; i++) {
    const diff = Number(bars[i].close) - Number(bars[i - 1].close);
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (p - 1) + gain) / p;
    avgLoss = (avgLoss * (p - 1) + loss) / p;
    out.push({ time: bars[i].time, value: toRsi(avgGain, avgLoss) });
  }
  return out;
}

export function calcMACD(bars, fast = 12, slow = 26, signal = 9) {
  if (!Array.isArray(bars) || bars.length < slow) {
    return { macd: [], signal: [], histogram: [] };
  }
  const fastEma = calcEMA(bars, fast);
  const slowEma = calcEMA(bars, slow);
  const macdLine = [];
  for (let i = 0; i < bars.length; i++) {
    const fv = fastEma[i]?.value;
    const sv = slowEma[i]?.value;
    if (!Number.isFinite(fv) || !Number.isFinite(sv)) continue;
    macdLine.push({ time: bars[i].time, value: round2(fv - sv) });
  }
  if (macdLine.length < signal) {
    return { macd: macdLine, signal: [], histogram: [] };
  }
  const k = 2 / (signal + 1);
  let prevSig = macdLine[0].value;
  const sigLine = [];
  const hist = [];
  for (let i = 0; i < macdLine.length; i++) {
    const m = macdLine[i].value;
    prevSig = i === 0 ? m : m * k + prevSig * (1 - k);
    const sv = round2(prevSig);
    const hv = round2(m - sv);
    sigLine.push({ time: macdLine[i].time, value: sv });
    hist.push({
      time: macdLine[i].time,
      value: hv,
      color: hv >= 0 ? "rgba(8, 153, 129, 0.72)" : "rgba(242, 54, 69, 0.72)",
    });
  }
  return { macd: macdLine, signal: sigLine, histogram: hist };
}

export function computeAllIndicators(bars, active = DEFAULT_INDICATORS) {
  if (!Array.isArray(bars) || !bars.length) {
    return {
      ema9: [],
      ema20: [],
      ema50: [],
      ema200: [],
      sma20: [],
      sma50: [],
      vwap: [],
      bb: { upper: [], middle: [], lower: [] },
      supertrend: [],
      rsi: [],
      macd: { macd: [], signal: [], histogram: [] },
    };
  }
  return {
    ema9: active.ema9 ? calcEMA(bars, 9) : [],
    ema20: active.ema20 ? calcEMA(bars, 20) : [],
    ema50: active.ema50 ? calcEMA(bars, 50) : [],
    ema200: active.ema200 ? calcEMA(bars, 200) : [],
    sma20: active.sma20 ? calcSMA(bars, 20) : [],
    sma50: active.sma50 ? calcSMA(bars, 50) : [],
    vwap: active.vwap ? calcVWAP(bars) : [],
    bb: active.bb
      ? calcBollingerBands(bars, 20, 2)
      : { upper: [], middle: [], lower: [] },
    supertrend: active.supertrend ? calcSupertrend(bars, 10, 3) : [],
    rsi: active.rsi ? calcRSI(bars, 14) : [],
    macd: active.macd
      ? calcMACD(bars, 12, 26, 9)
      : { macd: [], signal: [], histogram: [] },
  };
}
