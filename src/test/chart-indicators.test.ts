import { describe, expect, it } from "vitest";
import {
  DEFAULT_INDICATORS,
  INDICATOR_DEFS,
  calcBollingerBands,
  calcEMA,
  calcMACD,
  calcRSI,
  calcSMA,
  calcSupertrend,
  calcVWAP,
  computeAllIndicators,
} from "../lib/chart-indicators";

function makeBars(count = 60, startPrice = 24000, step = 15) {
  const baseTime = 1735614900; // 2024-12-31 09:15 IST approx
  const out = [];
  let price = startPrice;
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i / 4) * 28 + (i % 5 === 0 ? 12 : -4);
    const open = price;
    const close = +(open + wave + step * 0.1).toFixed(2);
    const high = +(Math.max(open, close) + 18).toFixed(2);
    const low = +(Math.min(open, close) - 16).toFixed(2);
    out.push({
      time: baseTime + i * 300,
      open,
      high,
      low,
      close,
      volume: 1000 + i * 25,
    });
    price = close;
  }
  return out;
}

describe("chart-indicators", () => {
  it("defines expected overlay and oscillator indicators", () => {
    const ids = INDICATOR_DEFS.map((d) => d.id);
    expect(ids).toContain("ema9");
    expect(ids).toContain("ema20");
    expect(ids).toContain("ema50");
    expect(ids).toContain("ema200");
    expect(ids).toContain("sma20");
    expect(ids).toContain("sma50");
    expect(ids).toContain("vwap");
    expect(ids).toContain("bb");
    expect(ids).toContain("supertrend");
    expect(ids).toContain("volume");
    expect(ids).toContain("rsi");
    expect(ids).toContain("macd");
    expect(DEFAULT_INDICATORS.ema20).toBe(true);
    expect(DEFAULT_INDICATORS.volume).toBe(true);
    expect(DEFAULT_INDICATORS.rsi).toBe(false);
  });

  it("handles empty bars safely across all calculations", () => {
    expect(calcEMA([], 20)).toEqual([]);
    expect(calcSMA([], 20)).toEqual([]);
    expect(calcVWAP([])).toEqual([]);
    expect(calcBollingerBands([], 20, 2)).toEqual({
      upper: [],
      middle: [],
      lower: [],
    });
    expect(calcSupertrend([], 10, 3)).toEqual([]);
    expect(calcRSI([], 14)).toEqual([]);
    expect(calcMACD([], 12, 26, 9)).toEqual({
      macd: [],
      signal: [],
      histogram: [],
    });
  });

  it("computes EMA and SMA accurately", () => {
    const bars = makeBars(40, 100, 5);
    const ema = calcEMA(bars, 9);
    const sma = calcSMA(bars, 20);
    expect(ema).toHaveLength(40);
    expect(ema[0].value).toBe(bars[0].close);
    expect(sma).toHaveLength(21);
    const manualSma0 = bars.slice(0, 20).reduce((s, b) => s + b.close, 0) / 20;
    expect(sma[0].value).toBeCloseTo(manualSma0, 1);
  });

  it("computes VWAP anchored per IST trading session", () => {
    const day1Start = 1735614900; // IST day 1
    const day2Start = day1Start + 86400; // IST day 2
    const bars = [
      {
        time: day1Start,
        open: 100,
        high: 110,
        low: 90,
        close: 100,
        volume: 10,
      },
      {
        time: day1Start + 300,
        open: 100,
        high: 120,
        low: 100,
        close: 110,
        volume: 10,
      },
      {
        time: day2Start,
        open: 200,
        high: 210,
        low: 190,
        close: 200,
        volume: 5,
      },
    ];
    const vwap = calcVWAP(bars);
    expect(vwap).toHaveLength(3);
    expect(vwap[0].value).toBe(100);
    // Day 2 resets, so TP of bar 2 = (210 + 190 + 200) / 3 = 200
    expect(vwap[2].value).toBe(200);
  });

  it("computes Bollinger Bands with upper >= middle >= lower", () => {
    const bars = makeBars(50);
    const bb = calcBollingerBands(bars, 20, 2);
    expect(bb.middle).toHaveLength(31);
    for (let i = 0; i < bb.middle.length; i++) {
      expect(bb.upper[i].value).toBeGreaterThanOrEqual(bb.middle[i].value);
      expect(bb.middle[i].value).toBeGreaterThanOrEqual(bb.lower[i].value);
    }
  });

  it("computes Supertrend with valid trend direction and colors", () => {
    const bars = makeBars(45, 25000, 40);
    const st = calcSupertrend(bars, 10, 3);
    expect(st.length).toBe(35);
    for (const pt of st) {
      expect([1, -1]).toContain(pt.trend);
      expect(pt.color).toBe(pt.trend === 1 ? "#089981" : "#F23645");
      expect(Number.isFinite(pt.value)).toBe(true);
    }
  });

  it("computes RSI bounded between 0 and 100 and MACD aligned", () => {
    const bars = makeBars(60, 24000, 10);
    const rsi = calcRSI(bars, 14);
    expect(rsi.length).toBe(46);
    for (const pt of rsi) {
      expect(pt.value).toBeGreaterThanOrEqual(0);
      expect(pt.value).toBeLessThanOrEqual(100);
    }

    const flatBars = Array.from({ length: 20 }, (_, i) => ({
      time: 1735614900 + i * 300,
      open: 100,
      high: 100,
      low: 100,
      close: 100,
      volume: 10,
    }));
    const flatRsi = calcRSI(flatBars, 14);
    expect(flatRsi[0].value).toBe(50);

    const macd = calcMACD(bars, 12, 26, 9);
    expect(macd.macd.length).toBe(60);
    expect(macd.signal.length).toBe(60);
    expect(macd.histogram.length).toBe(60);
    expect(macd.histogram[macd.histogram.length - 1].value).toBeCloseTo(
      macd.macd[macd.macd.length - 1].value -
        macd.signal[macd.signal.length - 1].value,
      1,
    );
  });

  it("computes only active indicators in computeAllIndicators", () => {
    const bars = makeBars(60);
    const out = computeAllIndicators(bars, {
      ...DEFAULT_INDICATORS,
      ema9: true,
      rsi: true,
      macd: true,
      vwap: false,
    });
    expect(out.ema9.length).toBe(60);
    expect(out.ema20.length).toBe(60);
    expect(out.vwap).toEqual([]);
    expect(out.rsi.length).toBe(46);
    expect(out.macd.macd.length).toBe(60);
  });
});
