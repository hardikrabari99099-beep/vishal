import { describe, expect, it } from "vitest";
import { applyLiveQuoteToCandle } from "../lib/chart-live-quote";
import {
  getKiteFeedStatus,
  isKiteConfigured,
  resolveKiteInstrument,
} from "../server/kite-feed";
import { resolveInstrument } from "../server/market-data";

describe("kite-feed adapter", () => {
  it("reports unconfigured cleanly when Kite env vars are missing", () => {
    const prevKey = process.env["KITE_API_KEY"];
    const prevToken = process.env["KITE_ACCESS_TOKEN"];
    delete process.env["KITE_API_KEY"];
    delete process.env["KITE_ACCESS_TOKEN"];
    try {
      expect(isKiteConfigured()).toBe(false);
      const status = getKiteFeedStatus();
      expect(status.configured).toBe(false);
      expect(status.authHealthy).toBe(false);
      expect(status.connected).toBe(false);
    } finally {
      if (prevKey !== undefined) process.env["KITE_API_KEY"] = prevKey;
      if (prevToken !== undefined) process.env["KITE_ACCESS_TOKEN"] = prevToken;
    }
  });

  it("maps core NSE and BSE indices to official Kite Connect tokens and keys", () => {
    expect(resolveKiteInstrument(resolveInstrument("NIFTY"))).toEqual({
      exchange: "NSE",
      tradingsymbol: "NIFTY 50",
      quoteKey: "NSE:NIFTY 50",
      token: 256265,
    });
    expect(resolveKiteInstrument(resolveInstrument("BANKNIFTY"))).toEqual({
      exchange: "NSE",
      tradingsymbol: "NIFTY BANK",
      quoteKey: "NSE:NIFTY BANK",
      token: 260105,
    });
    expect(resolveKiteInstrument(resolveInstrument("SENSEX"))).toEqual({
      exchange: "BSE",
      tradingsymbol: "SENSEX",
      quoteKey: "BSE:SENSEX",
      token: 265,
    });
    expect(resolveKiteInstrument(resolveInstrument("MIDCPNIFTY"))).toEqual({
      exchange: "NSE",
      tradingsymbol: "NIFTY MID SELECT",
      quoteKey: "NSE:NIFTY MID SELECT",
      token: 288009,
    });
  });

  it("maps NSE and BSE equities cleanly and skips synthetic option/future symbols", () => {
    expect(resolveKiteInstrument(resolveInstrument("RELIANCE"))).toMatchObject({
      exchange: "NSE",
      tradingsymbol: "RELIANCE",
      quoteKey: "NSE:RELIANCE",
    });
    expect(
      resolveKiteInstrument(resolveInstrument("RELIANCE.BO")),
    ).toMatchObject({
      exchange: "BSE",
      tradingsymbol: "RELIANCE",
      quoteKey: "BSE:RELIANCE",
    });
    expect(resolveKiteInstrument(resolveInstrument("NIFTYFUT"))).toBeNull();
    expect(resolveKiteInstrument(resolveInstrument("NIFTY25100CE"))).toBeNull();
  });

  it("accepts Kite as an authoritative live source in applyLiveQuoteToCandle", () => {
    const now = Date.UTC(2026, 11, 31, 6, 45, 20);
    const bucketStart = Math.floor(now / 300_000) * 300;
    const candle = {
      time: bucketStart,
      open: 25070,
      high: 25080,
      low: 25065,
      close: 25075,
      volume: 1000,
    };
    const updated = applyLiveQuoteToCandle(
      candle,
      {
        ltp: 25085.5,
        source: "Kite",
        marketStatus: "LIVE",
        updatedAt: new Date(now).toISOString(),
      },
      "5m",
      now,
    );
    expect(updated).not.toBeNull();
    expect(updated?.close).toBe(25085.5);
    expect(updated?.high).toBe(25085.5);
  });

  it("builds official Zerodha login URL and extracts request_token safely", async () => {
    const { extractKiteRequestToken, getKiteLoginUrl } =
      await import("../server/kite-feed");
    const prevKey = process.env["KITE_API_KEY"];
    const prevSecret = process.env["KITE_API_SECRET"];
    const prevToken = process.env["KITE_ACCESS_TOKEN"];
    process.env["KITE_API_KEY"] = "testkey123456";
    process.env["KITE_API_SECRET"] = "testsecret123456";
    delete process.env["KITE_ACCESS_TOKEN"];
    try {
      expect(getKiteLoginUrl()).toBe(
        "https://kite.zerodha.com/connect/login?v=3&api_key=testkey123456",
      );
      expect(getKiteFeedStatus().needsDailyLogin).toBe(true);
      expect(
        extractKiteRequestToken(
          "https://example.com/api/kite/callback?action=login&status=success&request_token=abcXYZ123456",
        ),
      ).toBe("abcXYZ123456");
      expect(extractKiteRequestToken("abcXYZ123456")).toBe("abcXYZ123456");
      expect(extractKiteRequestToken("bad")).toBeNull();
      expect(extractKiteRequestToken("javascript:alert(1)")).toBeNull();
    } finally {
      if (prevKey === undefined) delete process.env["KITE_API_KEY"];
      else process.env["KITE_API_KEY"] = prevKey;
      if (prevSecret === undefined) delete process.env["KITE_API_SECRET"];
      else process.env["KITE_API_SECRET"] = prevSecret;
      if (prevToken === undefined) delete process.env["KITE_ACCESS_TOKEN"];
      else process.env["KITE_ACCESS_TOKEN"] = prevToken;
    }
  });

  it("strips quotes from .env fallback credentials and restores persisted runtime sessions", async () => {
    const {
      clearRuntimeKiteAccessToken,
      restoreKiteRuntimeSession,
      setKiteEnvFallbacks,
    } = await import("../server/kite-feed");
    const prevKey = process.env["KITE_API_KEY"];
    const prevSecret = process.env["KITE_API_SECRET"];
    const prevToken = process.env["KITE_ACCESS_TOKEN"];
    delete process.env["KITE_API_KEY"];
    delete process.env["KITE_API_SECRET"];
    delete process.env["KITE_ACCESS_TOKEN"];
    try {
      setKiteEnvFallbacks({
        apiKey: ' "fallbackkey123" ',
        apiSecret: "'fallbacksecret456'",
        accessToken: "",
      });
      expect(getKiteFeedStatus().hasApiKey).toBe(true);
      expect(getKiteFeedStatus().hasApiSecret).toBe(true);
      expect(getKiteFeedStatus().hasAccessToken).toBe(false);

      restoreKiteRuntimeSession(" 'restoredtoken99999' ", {
        userName: "Demo User",
        userId: "DU1234",
      });
      const restored = getKiteFeedStatus();
      expect(restored.hasAccessToken).toBe(true);
      expect(restored.configured).toBe(true);
      expect(restored.authHealthy).toBe(true);
      expect(restored.userId).toBe("DU1234");
    } finally {
      clearRuntimeKiteAccessToken();
      setKiteEnvFallbacks({ apiKey: "", apiSecret: "", accessToken: "" });
      if (prevKey !== undefined) process.env["KITE_API_KEY"] = prevKey;
      if (prevSecret !== undefined) process.env["KITE_API_SECRET"] = prevSecret;
      if (prevToken !== undefined) process.env["KITE_ACCESS_TOKEN"] = prevToken;
    }
  });
});
