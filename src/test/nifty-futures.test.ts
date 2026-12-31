import { describe, expect, it } from "vitest";
import {
  OPTION_UNDERLYINGS,
  STOCK_FUTURE_SPECS,
  computeFuturePrice,
  extractUnderlyingFromSymbol,
  getUpcomingMonthlyFutures,
  isFutureSymbol,
} from "../lib/options-chain";
import {
  computeFutureCarryPrice,
  getCandles,
  getQuotes,
  parseFutureSymbol,
  resolveInstrument,
  searchSymbols,
} from "../server/market-data";

describe("All NSE/BSE index & stock futures support", () => {
  it("generates all 12 monthly NIFTY futures contracts with ascending DTE", () => {
    const futs = getUpcomingMonthlyFutures("NIFTY", 12);
    expect(futs.length).toBe(12);
    expect(futs.slice(0, 3).map((f) => f.tag)).toEqual(["Near", "Next", "Far"]);
    expect(futs[3]?.tag).toBe("M+4");
    expect(futs[11]?.tag).toBe("M+12");
    for (let i = 0; i < futs.length; i++) {
      const f = futs[i]!;
      expect(f.symbol).toMatch(/^NIFTY\d{2}[A-Z]{3}FUT$/);
      expect(f.lot).toBe(65);
      expect(f.exchange).toBe("NSE");
      expect(isFutureSymbol(f.symbol)).toBe(true);
      expect(extractUnderlyingFromSymbol(f.symbol)).toBe("NIFTY");
      if (i > 0) expect(f.dteDays).toBeGreaterThan(futs[i - 1]!.dteDays);
    }
  });

  it("includes all 7 index futures and 52 NSE stock futures with lot sizes", () => {
    expect(OPTION_UNDERLYINGS.length).toBe(7);
    expect(STOCK_FUTURE_SPECS.length).toBeGreaterThanOrEqual(50);
    for (const u of OPTION_UNDERLYINGS) {
      const inst = resolveInstrument(`${u.symbol}FUT`);
      expect(inst.kind).toBe("FUTURE");
      expect(inst.lot).toBe(u.lot);
      expect(inst.exchange).toBe(u.exchange);
    }
    const rel = resolveInstrument("RELIANCEFUT");
    expect(rel.kind).toBe("FUTURE");
    expect(rel.lot).toBe(500);
    const tcs = resolveInstrument("TCSFUT");
    expect(tcs.kind).toBe("FUTURE");
    expect(tcs.lot).toBe(175);
    const sbin = resolveInstrument("SBINFUT");
    expect(sbin.kind).toBe("FUTURE");
    expect(sbin.lot).toBe(750);
    const maruti = resolveInstrument("MARUTIFUT");
    expect(maruti.kind).toBe("FUTURE");
    expect(maruti.lot).toBe(50);
  });

  it("computes realistic cost-of-carry futures prices above spot", () => {
    const spot = 25000;
    const near = computeFuturePrice(spot, 15);
    const next = computeFuturePrice(spot, 45);
    const far = computeFuturePrice(spot, 75);
    expect(near).toBeGreaterThan(spot);
    expect(next).toBeGreaterThan(near);
    expect(far).toBeGreaterThan(next);
    expect(computeFutureCarryPrice(spot, 15)).toBe(near);
  });

  it("parses monthly index and stock futures symbols accurately", () => {
    const nifty = parseFutureSymbol("NIFTY 27JAN FUT");
    expect(nifty?.symbol).toBe("NIFTY27JANFUT");
    expect(nifty?.kind).toBe("FUTURE");
    expect(nifty?.lot).toBe(65);

    const relJan = parseFutureSymbol("RELIANCE27JANFUT");
    expect(relJan?.symbol).toBe("RELIANCE27JANFUT");
    expect(relJan?.kind).toBe("FUTURE");
    expect(relJan?.lot).toBe(500);
    expect(relJan?.underlyingSymbol).toBe("RELIANCE");
  });

  it("surfaces both index and stock futures across symbol search", async () => {
    const allFut = await searchSymbols("FUTURES");
    expect(allFut.length).toBeGreaterThan(10);
    expect(allFut.some((r) => r.symbol === "NIFTYFUT")).toBe(true);
    expect(allFut.some((r) => r.symbol === "BANKEXFUT")).toBe(true);
    expect(allFut.some((r) => r.symbol === "RELIANCEFUT")).toBe(true);

    const relFut = await searchSymbols("RELIANCE FUT");
    expect(relFut.some((r) => r.symbol === "RELIANCEFUT")).toBe(true);
    expect(
      relFut.filter(
        (r) => r.symbol.startsWith("RELIANCE") && r.kind === "FUTURE",
      ).length,
    ).toBeGreaterThanOrEqual(4);
  });

  it("derives chart candles and quotes for index and stock futures", async () => {
    for (const sym of ["NIFTYFUT", "NIFTYNEXT50FUT", "RELIANCEFUT"]) {
      const chart = await getCandles(sym, "5m");
      expect(chart.symbol).toBe(sym);
      expect(Array.isArray(chart.candles)).toBe(true);
      if (chart.quote) {
        expect(chart.quote.kind).toBe("FUTURE");
        expect(chart.quote.ltp).toBeGreaterThan(0);
      }
    }
    const qRes = await getQuotes(["NIFTYFUT", "BANKEXFUT", "RELIANCEFUT"]);
    expect(Array.isArray(qRes.quotes)).toBe(true);
  });
});
