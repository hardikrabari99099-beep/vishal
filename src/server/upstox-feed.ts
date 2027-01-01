// Server-only Upstox market data adapter powered by the official upstox-js-sdk
// (https://github.com/upstox/upstox-nodejs).
// Credentials stay exclusively in server-side process.env and are never sent to clients.

import type {
  MarketCandle,
  MarketInstrument,
  MarketQuote,
} from "./market-data";

export type UpstoxLiveTick = {
  symbol: string;
  instrumentKey: string;
  ltp: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  volume: number;
  ts: number;
};

type TickListener = (tick: UpstoxLiveTick) => void;

type UpstoxSdkModule = {
  ApiClient: {
    instance: {
      authentications: Record<string, { accessToken?: string }>;
    };
  };
  MarketQuoteApi: new () => {
    getFullMarketQuote: (
      symbol: string,
      apiVersion: string,
      cb: (err: unknown, data: unknown, response?: { status?: number }) => void,
    ) => void;
  };
  HistoryV3Api: new () => {
    getHistoricalCandleData1: (
      instrumentKey: string,
      unit: string,
      interval: string,
      toDate: string,
      fromDate: string,
      cb: (err: unknown, data: unknown, response?: { status?: number }) => void,
    ) => void;
    getIntraDayCandleData: (
      instrumentKey: string,
      unit: string,
      interval: string,
      cb: (err: unknown, data: unknown, response?: { status?: number }) => void,
    ) => void;
  };
  MarketDataStreamerV3: new (
    instrumentKeys?: string[],
    mode?: string,
  ) => {
    on: (event: string, listener: (...args: unknown[]) => void) => void;
    connect: () => Promise<void> | void;
    disconnect: () => void;
    subscribe: (keys: string[], mode: string) => void;
  };
};

// Known Upstox instrument keys for Indian indices and liquid NSE equities.
// Other stocks are dynamically resolved via Upstox instrument search (cached 24h).
const STATIC_UPSTOX_KEYS: Record<string, string> = {
  NIFTY: "NSE_INDEX|Nifty 50",
  BANKNIFTY: "NSE_INDEX|Nifty Bank",
  FINNIFTY: "NSE_INDEX|Nifty Fin Service",
  MIDCPNIFTY: "NSE_INDEX|NIFTY MID SELECT",
  NIFTYNEXT50: "NSE_INDEX|Nifty Next 50",
  INDIAVIX: "NSE_INDEX|India VIX",
  SENSEX: "BSE_INDEX|SENSEX",
  BANKEX: "BSE_INDEX|BANKEX",
  RELIANCE: "NSE_EQ|INE002A01018",
  HDFCBANK: "NSE_EQ|INE040A01034",
  ICICIBANK: "NSE_EQ|INE090A01021",
  INFY: "NSE_EQ|INE009A01021",
  TCS: "NSE_EQ|INE467B01029",
  SBIN: "NSE_EQ|INE062A01020",
  BHARTIARTL: "NSE_EQ|INE397D01024",
  ITC: "NSE_EQ|INE154A01025",
  KOTAKBANK: "NSE_EQ|INE237A01028",
  LT: "NSE_EQ|INE018A01030",
  AXISBANK: "NSE_EQ|INE238A01034",
  BAJFINANCE: "NSE_EQ|INE296A01024",
  MARUTI: "NSE_EQ|INE585B01010",
  SUNPHARMA: "NSE_EQ|INE044A01036",
  TITAN: "NSE_EQ|INE280A01028",
  ASIANPAINT: "NSE_EQ|INE021A01026",
  WIPRO: "NSE_EQ|INE075A01022",
  HCLTECH: "NSE_EQ|INE860A01027",
  NTPC: "NSE_EQ|INE733E01010",
  POWERGRID: "NSE_EQ|INE752E01010",
  TATASTEEL: "NSE_EQ|INE081A01020",
  HINDUNILVR: "NSE_EQ|INE030A01027",
  ULTRACEMCO: "NSE_EQ|INE481G01011",
  "M&M": "NSE_EQ|INE101A01026",
  "BAJAJ-AUTO": "NSE_EQ|INE917I01010",
  ADANIENT: "NSE_EQ|INE423A01024",
  ADANIPORTS: "NSE_EQ|INE742F01042",
  HAL: "NSE_EQ|INE066F01020",
  BEL: "NSE_EQ|INE263A01024",
  ONGC: "NSE_EQ|INE213A01029",
  COALINDIA: "NSE_EQ|INE522F01014",
  INDUSINDBK: "NSE_EQ|INE095A01012",
  JSWSTEEL: "NSE_EQ|INE019A01038",
  TECHM: "NSE_EQ|INE669C01036",
  DRREDDY: "NSE_EQ|INE089A01031",
  CIPLA: "NSE_EQ|INE059A01026",
  NESTLEIND: "NSE_EQ|INE239A01024",
  BAJAJFINSV: "NSE_EQ|INE918I01026",
  HINDALCO: "NSE_EQ|INE038A01020",
  TATACONSUM: "NSE_EQ|INE192A01025",
  EICHERMOT: "NSE_EQ|INE066A01021",
  HEROMOTOCO: "NSE_EQ|INE158A01026",
  APOLLOHOSP: "NSE_EQ|INE437A01024",
  BPCL: "NSE_EQ|INE029A01011",
  TRENT: "NSE_EQ|INE849A01020",
  IRCTC: "NSE_EQ|INE335Y01020",
};

const UPSTOX_TF_MAP: Record<
  string,
  {
    unit: "minutes" | "hours" | "days";
    interval: string;
    lookbackDays: number;
    limit: number;
  }
> = {
  "1m": { unit: "minutes", interval: "1", lookbackDays: 5, limit: 360 },
  "3m": { unit: "minutes", interval: "3", lookbackDays: 7, limit: 360 },
  "5m": { unit: "minutes", interval: "5", lookbackDays: 20, limit: 400 },
  "15m": { unit: "minutes", interval: "15", lookbackDays: 35, limit: 360 },
  "30m": { unit: "minutes", interval: "30", lookbackDays: 60, limit: 360 },
  "1h": { unit: "hours", interval: "1", lookbackDays: 120, limit: 360 },
  "1D": { unit: "days", interval: "1", lookbackDays: 500, limit: 365 },
};

const dynamicKeyCache = new Map<string, { key: string | null; ts: number }>();
const keyToSymbol = new Map<string, string>();
const liveTickCache = new Map<string, UpstoxLiveTick>();
const tickListeners = new Set<TickListener>();
const subscribedKeys = new Set<string>();

let sdkPromise: Promise<UpstoxSdkModule | null> | null = null;
let lastConfiguredToken = "";
let authBlockedUntil = 0;
let wsBlockedUntil = 0;
let streamerConnected = false;
let streamerStarting = false;
let streamerInstance: InstanceType<
  UpstoxSdkModule["MarketDataStreamerV3"]
> | null = null;
let lastTickAt: string | null = null;

for (const [sym, key] of Object.entries(STATIC_UPSTOX_KEYS)) {
  keyToSymbol.set(key, sym);
}

function getAccessToken(): string {
  return String(process.env["UPSTOX_ACCESS_TOKEN"] || "").trim();
}

export function isUpstoxConfigured(): boolean {
  const token = getAccessToken();
  if (token.length < 20) return false;
  if (lastConfiguredToken && token !== lastConfiguredToken) {
    authBlockedUntil = 0;
  }
  return Date.now() >= authBlockedUntil;
}

export function getUpstoxFeedStatus() {
  const hasToken = getAccessToken().length >= 20;
  return {
    provider: hasToken && Date.now() >= authBlockedUntil ? "Upstox" : "Hybrid",
    configured: hasToken,
    authHealthy: hasToken && Date.now() >= authBlockedUntil,
    connected: streamerConnected,
    subscribedCount: subscribedKeys.size,
    lastTickAt,
  };
}

function noteUpstoxError(err: unknown, status?: number) {
  const code =
    status ??
    Number(
      (
        err as {
          status?: number;
          statusCode?: number;
          response?: { status?: number };
        }
      )?.status ??
        (err as { statusCode?: number })?.statusCode ??
        (err as { response?: { status?: number } })?.response?.status ??
        0,
    );
  if (code === 401 || code === 403) {
    // Pause calls when the daily Upstox token is expired or unauthorized; resets automatically when token changes
    authBlockedUntil = Date.now() + 60 * 60 * 1000;
    streamerConnected = false;
  } else if (code === 429) {
    authBlockedUntil = Date.now() + 30 * 1000;
  }
}

async function loadSdk(): Promise<UpstoxSdkModule | null> {
  if (process.env["VITEST"]) return null;
  if (!sdkPromise) {
    sdkPromise = import("upstox-js-sdk")
      .then((mod) => {
        const resolved = ((mod as { default?: unknown }).default ??
          mod) as UpstoxSdkModule;
        return resolved && resolved.ApiClient ? resolved : null;
      })
      .catch(() => null);
  }
  const sdk = await sdkPromise;
  if (!sdk) return null;
  const token = getAccessToken();
  if (!token) return null;
  if (token !== lastConfiguredToken) {
    const client = sdk.ApiClient.instance;
    client.authentications["OAUTH2"] = {
      ...(client.authentications["OAUTH2"] || {}),
      accessToken: token,
    };
    lastConfiguredToken = token;
    authBlockedUntil = 0;
  }
  return sdk;
}

function isValidSymbolToken(sym: string): boolean {
  return /^[A-Z0-9.&_-]{1,24}$/.test(sym);
}

export async function resolveUpstoxInstrumentKey(
  inst: MarketInstrument,
): Promise<string | null> {
  if (inst.kind === "OPTION" || inst.kind === "FUTURE") return null;
  const cleanSym = String(inst.symbol || "")
    .trim()
    .toUpperCase()
    .replace(/\.(NS|BO)$/, "");
  if (!isValidSymbolToken(cleanSym)) return null;

  const staticKey = STATIC_UPSTOX_KEYS[cleanSym];
  if (staticKey) {
    keyToSymbol.set(staticKey, cleanSym);
    return staticKey;
  }

  const cached = dynamicKeyCache.get(cleanSym);
  if (cached && Date.now() - cached.ts < 24 * 60 * 60 * 1000) {
    return cached.key;
  }

  const token = getAccessToken();
  if (!token || Date.now() < authBlockedUntil || process.env["VITEST"]) {
    return null;
  }

  try {
    const seg = inst.exchange === "BSE" ? "BSE_EQ" : "NSE_EQ";
    const url = `https://api.upstox.com/v2/instrument/search?query=${encodeURIComponent(cleanSym)}&segments=${encodeURIComponent(seg)}&records=5`;
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(1800),
    });
    if (!resp.ok) {
      noteUpstoxError(null, resp.status);
      return null;
    }
    const payload = (await resp.json()) as {
      data?: Array<{
        instrument_key?: string;
        trading_symbol?: string;
      }>;
    };
    const exact = (payload.data || []).find(
      (item) => String(item.trading_symbol || "").toUpperCase() === cleanSym,
    );
    const key =
      exact?.instrument_key || payload.data?.[0]?.instrument_key || null;
    dynamicKeyCache.set(cleanSym, { key, ts: Date.now() });
    if (key) keyToSymbol.set(key, cleanSym);
    return key;
  } catch {
    return null;
  }
}

export function getUpstoxLiveTick(symbol: string): UpstoxLiveTick | null {
  const tick = liveTickCache.get(String(symbol || "").toUpperCase());
  if (!tick) return null;
  if (Date.now() - tick.ts > 30_000) return null;
  return tick;
}

export function subscribeUpstoxTicks(listener: TickListener): () => void {
  tickListeners.add(listener);
  return () => {
    tickListeners.delete(listener);
  };
}

function parseStreamerFeedItem(
  instrumentKey: string,
  item: Record<string, unknown>,
): UpstoxLiveTick | null {
  const symbol =
    keyToSymbol.get(instrumentKey) ||
    keyToSymbol.get(instrumentKey.replace(":", "|"));
  if (!symbol) return null;

  const fullFeed = item["fullFeed"] as Record<string, unknown> | undefined;
  const marketFF = fullFeed?.["marketFF"] as
    Record<string, unknown> | undefined;
  const indexFF = fullFeed?.["indexFF"] as Record<string, unknown> | undefined;
  const ff = marketFF || indexFF;
  const ltpc = (ff?.["ltpc"] || item["ltpc"]) as
    Record<string, unknown> | undefined;
  const ltp = Number(ltpc?.["ltp"] ?? 0);
  if (!Number.isFinite(ltp) || ltp <= 0) return null;

  const prevClose = Number(ltpc?.["cp"] ?? ltp) || ltp;
  const ohlcObj = ff?.["marketOHLC"] as
    { ohlc?: Array<Record<string, unknown>> } | undefined;
  const dayBar =
    ohlcObj?.ohlc?.find((b) => String(b["interval"] || "") === "1d") ||
    ohlcObj?.ohlc?.[0];

  const prev = liveTickCache.get(symbol);
  const open = Number(dayBar?.["open"] ?? prev?.open ?? ltp) || ltp;
  const high = Math.max(
    Number(dayBar?.["high"] ?? prev?.high ?? ltp) || ltp,
    ltp,
  );
  const low = Math.min(Number(dayBar?.["low"] ?? prev?.low ?? ltp) || ltp, ltp);
  const volume = Number(ff?.["vtt"] ?? dayBar?.["vol"] ?? prev?.volume ?? 0);
  const change = +(ltp - prevClose).toFixed(2);
  const changePct =
    prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;

  return {
    symbol,
    instrumentKey,
    ltp: +ltp.toFixed(2),
    prevClose: +prevClose.toFixed(2),
    open: +open.toFixed(2),
    high: +high.toFixed(2),
    low: +low.toFixed(2),
    change,
    changePct,
    volume: Number.isFinite(volume) ? volume : 0,
    ts: Date.now(),
  };
}

export async function ensureUpstoxStreamer(keys: string[]): Promise<void> {
  if (
    !isUpstoxConfigured() ||
    process.env["VITEST"] ||
    Date.now() < wsBlockedUntil
  ) {
    return;
  }
  const cleanKeys = keys.filter(
    (k) => typeof k === "string" && k.includes("|") && !subscribedKeys.has(k),
  );
  if (!streamerInstance && !streamerStarting) {
    streamerStarting = true;
    try {
      const sdk = await loadSdk();
      if (!sdk) {
        streamerStarting = false;
        return;
      }
      const initialKeys = Array.from(
        new Set([
          ...Object.values(STATIC_UPSTOX_KEYS).slice(0, 12),
          ...cleanKeys,
        ]),
      );
      initialKeys.forEach((k) => subscribedKeys.add(k));
      const streamer = new sdk.MarketDataStreamerV3(initialKeys, "full");
      streamerInstance = streamer;

      streamer.on("open", () => {
        streamerConnected = true;
      });
      streamer.on("message", (raw: unknown) => {
        try {
          const text =
            typeof raw === "string"
              ? raw
              : raw instanceof Buffer
                ? raw.toString("utf8")
                : "";
          if (!text) return;
          const payload = JSON.parse(text) as {
            feeds?: Record<string, Record<string, unknown>>;
          };
          const feeds = payload?.feeds;
          if (!feeds || typeof feeds !== "object") return;
          for (const [k, item] of Object.entries(feeds)) {
            if (!item || typeof item !== "object") continue;
            const tick = parseStreamerFeedItem(k, item);
            if (!tick) continue;
            liveTickCache.set(tick.symbol, tick);
            lastTickAt = new Date(tick.ts).toISOString();
            for (const listener of tickListeners) {
              try {
                listener(tick);
              } catch {
                // isolate listener errors
              }
            }
          }
        } catch {
          // ignore malformed tick frames
        }
      });
      streamer.on("close", () => {
        streamerConnected = false;
        streamerInstance = null;
        wsBlockedUntil = Date.now() + 15_000;
      });
      streamer.on("error", (err: unknown) => {
        streamerConnected = false;
        noteUpstoxError(err);
        wsBlockedUntil = Date.now() + 30_000;
      });

      await streamer.connect();
    } catch {
      streamerConnected = false;
      streamerInstance = null;
      wsBlockedUntil = Date.now() + 30_000;
    } finally {
      streamerStarting = false;
    }
    return;
  }

  if (streamerInstance && streamerConnected && cleanKeys.length > 0) {
    try {
      const batch = cleanKeys.slice(0, 50);
      streamerInstance.subscribe(batch, "full");
      batch.forEach((k) => subscribedKeys.add(k));
    } catch {
      // ignore incremental subscribe error
    }
  }
}

export async function getUpstoxQuotes(
  insts: MarketInstrument[],
): Promise<Map<string, Partial<MarketQuote>>> {
  const out = new Map<string, Partial<MarketQuote>>();
  if (!isUpstoxConfigured() || process.env["VITEST"] || !insts.length) {
    return out;
  }
  const resolved = await Promise.all(
    insts
      .filter((i) => i.kind !== "OPTION" && i.kind !== "FUTURE")
      .map(async (inst) => ({
        inst,
        key: await resolveUpstoxInstrumentKey(inst),
      })),
  );
  const valid = resolved.filter(
    (entry): entry is { inst: MarketInstrument; key: string } =>
      Boolean(entry.key),
  );
  if (!valid.length) return out;

  // Keep live WebSocket streamer subscribed to requested instruments
  void ensureUpstoxStreamer(valid.map((v) => v.key));

  const needRest: Array<{ inst: MarketInstrument; key: string }> = [];
  for (const entry of valid) {
    const tick = getUpstoxLiveTick(entry.inst.symbol);
    if (tick && Date.now() - tick.ts < 5_000) {
      out.set(entry.inst.symbol, {
        ltp: tick.ltp,
        prevClose: tick.prevClose,
        open: tick.open,
        high: tick.high,
        low: tick.low,
        change: tick.change,
        changePct: tick.changePct,
        volume: tick.volume,
        source: "Upstox",
      });
    } else {
      needRest.push(entry);
    }
  }

  if (!needRest.length) return out;
  const sdk = await loadSdk();
  if (!sdk) return out;

  try {
    const quoteApi = new sdk.MarketQuoteApi();
    const keysCsv = needRest
      .map((e) => e.key)
      .slice(0, 100)
      .join(",");
    const data = await new Promise<{
      data?: Record<string, Record<string, unknown>>;
    } | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), 2600);
      quoteApi.getFullMarketQuote(keysCsv, "2.0", (err, body, response) => {
        clearTimeout(timer);
        if (err) {
          noteUpstoxError(err, response?.status);
          resolve(null);
          return;
        }
        resolve(
          (body as { data?: Record<string, Record<string, unknown>> }) || null,
        );
      });
    });

    const rows = data?.data;
    if (!rows || typeof rows !== "object") return out;

    const byKey = new Map<string, MarketInstrument>();
    for (const entry of needRest) {
      byKey.set(entry.key, entry.inst);
      byKey.set(entry.key.replace("|", ":"), entry.inst);
    }

    for (const [respKey, row] of Object.entries(rows)) {
      if (!row || typeof row !== "object") continue;
      const inst =
        byKey.get(String(row["instrument_token"] || respKey)) ||
        byKey.get(respKey);
      if (!inst) continue;
      const ltp = Number(row["last_price"] ?? 0);
      if (!Number.isFinite(ltp) || ltp <= 0) continue;
      const ohlc = (row["ohlc"] || {}) as Record<string, unknown>;
      const netChange = Number(row["net_change"]);
      const closeVal = Number(ohlc["close"] ?? 0);
      const prevClose =
        Number.isFinite(netChange) && netChange !== 0
          ? +(ltp - netChange).toFixed(2)
          : closeVal > 0 && closeVal !== ltp
            ? +closeVal.toFixed(2)
            : ltp;
      const change = Number.isFinite(netChange)
        ? +netChange.toFixed(2)
        : +(ltp - prevClose).toFixed(2);
      const changePct =
        prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;
      const q: Partial<MarketQuote> = {
        ltp: +ltp.toFixed(2),
        prevClose,
        open: +(Number(ohlc["open"]) || ltp).toFixed(2),
        high: +Math.max(Number(ohlc["high"]) || ltp, ltp).toFixed(2),
        low: +Math.min(Number(ohlc["low"]) || ltp, ltp).toFixed(2),
        change,
        changePct,
        volume: Number(row["volume"] ?? 0) || 0,
        source: "Upstox",
      };
      out.set(inst.symbol, q);
      lastTickAt = new Date().toISOString();
    }
  } catch (err) {
    noteUpstoxError(err);
  }
  return out;
}

function formatIsoDateIst(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function formatCandleLabel(tsSec: number, tf: string): string {
  const d = new Date(tsSec * 1000);
  if (tf === "1D") {
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Kolkata",
    });
  }
  const datePart = d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
  const timePart = d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
  return `${datePart} ${timePart}`;
}

function parseCandleRows(raw: unknown): Array<{
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}> {
  const list =
    (raw as { data?: { candles?: unknown[][] } })?.data?.candles || [];
  if (!Array.isArray(list)) return [];
  const out: Array<{
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  }> = [];
  for (const row of list) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const ms = Date.parse(String(row[0]));
    if (!Number.isFinite(ms)) continue;
    const o = Number(row[1]);
    const h = Number(row[2]);
    const l = Number(row[3]);
    const c = Number(row[4]);
    const v = Number(row[5] ?? 0);
    if (![o, h, l, c].every((n) => Number.isFinite(n) && n > 0)) continue;
    out.push({
      time: Math.floor(ms / 1000),
      open: +o.toFixed(2),
      high: +Math.max(o, h, l, c).toFixed(2),
      low: +Math.min(o, h, l, c).toFixed(2),
      close: +c.toFixed(2),
      volume: Number.isFinite(v) && v >= 0 ? Math.round(v) : 0,
    });
  }
  return out;
}

export async function getUpstoxCandles(
  inst: MarketInstrument,
  tf = "5m",
  marketStatus: "LIVE" | "CLOSED" = "CLOSED",
): Promise<{ quote: MarketQuote; candles: MarketCandle[] } | null> {
  if (!isUpstoxConfigured() || process.env["VITEST"]) return null;
  const key = await resolveUpstoxInstrumentKey(inst);
  if (!key) return null;

  const sdk = await loadSdk();
  if (!sdk) return null;

  const cfg = UPSTOX_TF_MAP[tf] ?? UPSTOX_TF_MAP["5m"]!;
  const now = new Date();
  const toDate = formatIsoDateIst(now);
  const fromDate = formatIsoDateIst(
    new Date(now.getTime() - cfg.lookbackDays * 86_400_000),
  );

  const historyApi = new sdk.HistoryV3Api();
  const histPromise = new Promise<unknown>((resolve) => {
    const timer = setTimeout(() => resolve(null), 3200);
    historyApi.getHistoricalCandleData1(
      key,
      cfg.unit,
      cfg.interval,
      toDate,
      fromDate,
      (err, body, response) => {
        clearTimeout(timer);
        if (err) {
          noteUpstoxError(err, response?.status);
          resolve(null);
          return;
        }
        resolve(body);
      },
    );
  });

  const intradayPromise =
    tf === "1D"
      ? Promise.resolve(null)
      : new Promise<unknown>((resolve) => {
          const timer = setTimeout(() => resolve(null), 2600);
          historyApi.getIntraDayCandleData(
            key,
            cfg.unit,
            cfg.interval,
            (err, body, response) => {
              clearTimeout(timer);
              if (err) {
                noteUpstoxError(err, response?.status);
                resolve(null);
                return;
              }
              resolve(body);
            },
          );
        });

  const [histRaw, intraRaw] = await Promise.all([histPromise, intradayPromise]);
  const dedup = new Map<
    number,
    {
      time: number;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }
  >();

  for (const row of [
    ...parseCandleRows(histRaw),
    ...parseCandleRows(intraRaw),
  ]) {
    dedup.set(row.time, row);
  }

  const sorted = Array.from(dedup.values())
    .sort((a, b) => a.time - b.time)
    .slice(-cfg.limit);
  if (sorted.length < 15) return null;

  const candles: MarketCandle[] = sorted.map((b, idx) => ({
    i: idx,
    time: b.time,
    label: formatCandleLabel(b.time, tf),
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    volume: b.volume,
  }));

  const lastBar = candles[candles.length - 1]!;
  const lastDay = formatIsoDateIst(new Date(lastBar.time * 1000));
  const prevBars = candles.filter(
    (b) => formatIsoDateIst(new Date(b.time * 1000)) !== lastDay,
  );
  const dayBars = candles.filter(
    (b) => formatIsoDateIst(new Date(b.time * 1000)) === lastDay,
  );
  const liveTick = getUpstoxLiveTick(inst.symbol);
  const ltp = liveTick?.ltp ?? lastBar.close;
  const prevClose =
    liveTick?.prevClose ??
    prevBars[prevBars.length - 1]?.close ??
    candles[Math.max(0, candles.length - 2)]?.close ??
    lastBar.open;
  const open = liveTick?.open ?? dayBars[0]?.open ?? lastBar.open;
  const high = Math.max(
    liveTick?.high ?? lastBar.high,
    ...dayBars.map((b) => b.high),
    ltp,
  );
  const low = Math.min(
    liveTick?.low ?? lastBar.low,
    ...dayBars.map((b) => b.low),
    ltp,
  );
  const volume =
    liveTick?.volume || dayBars.reduce((acc, b) => acc + (b.volume || 0), 0);
  const change = +(ltp - prevClose).toFixed(2);
  const changePct =
    prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;

  const quote: MarketQuote = {
    symbol: inst.symbol,
    providerSymbol: inst.providerSymbol,
    name: inst.name,
    exchange: inst.exchange,
    kind: inst.kind,
    lot: inst.lot,
    ltp: +ltp.toFixed(2),
    prevClose: +prevClose.toFixed(2),
    open: +open.toFixed(2),
    high: +high.toFixed(2),
    low: +low.toFixed(2),
    change,
    changePct,
    volume,
    source: "Upstox",
    marketStatus,
    updatedAt: new Date().toISOString(),
  };

  // Start streaming live ticks for this active chart symbol
  void ensureUpstoxStreamer([key]);

  return { quote, candles };
}
