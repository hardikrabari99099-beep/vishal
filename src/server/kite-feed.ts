// Server-only Zerodha Kite Connect market data adapter powered by the official
// kiteconnect package. Credentials (KITE_API_KEY, KITE_API_SECRET, optional
// KITE_ACCESS_TOKEN) stay exclusively in server-side process.env and are never
// sent to clients.

import type {
  MarketCandle,
  MarketInstrument,
  MarketQuote,
} from "./market-data";

export type KiteLiveTick = {
  symbol: string;
  instrumentToken: number;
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

type TickListener = (tick: KiteLiveTick) => void;

type KiteInstrumentRef = {
  exchange: "NSE" | "BSE";
  tradingsymbol: string;
  quoteKey: string;
  token: number | null;
};

type KiteQuoteRow = {
  instrument_token?: number;
  timestamp?: string;
  last_trade_time?: string | null;
  last_price?: number;
  volume?: number;
  net_change?: number;
  ohlc?: {
    open?: number;
    high?: number;
    low?: number;
    close?: number;
  };
};

type KiteCandleRow = {
  date?: string | Date;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
};

type KiteTickRow = {
  instrument_token?: number;
  last_price?: number;
  volume_traded?: number;
  exchange_timestamp?: Date | string | null;
  last_trade_time?: Date | string | null;
  ohlc?: {
    open?: number;
    high?: number;
    low?: number;
    close?: number;
  };
};

type KiteConnectInstance = {
  setAccessToken: (accessToken: string) => void;
  getLoginURL?: () => string;
  generateSession: (
    requestToken: string,
    apiSecret: string,
  ) => Promise<{
    access_token?: string;
    user_name?: string;
    user_id?: string;
    login_time?: string | Date;
  }>;
  getQuote: (
    instruments: string | string[],
  ) => Promise<Record<string, KiteQuoteRow>>;
  getLTP: (
    instruments: string | string[],
  ) => Promise<
    Record<string, { instrument_token?: number; last_price?: number }>
  >;
  getInstruments: (exchange?: string) => Promise<
    Array<{
      instrument_token?: number | string;
      tradingsymbol?: string;
      exchange?: string;
    }>
  >;
  getHistoricalData: (
    instrumentToken: number | string,
    interval: string,
    fromDate: string | Date,
    toDate: string | Date,
  ) => Promise<KiteCandleRow[]>;
};

type KiteTickerInstance = {
  modeFull: "full";
  modeQuote: "quote";
  modeLTP: "ltp";
  autoReconnect: (
    enable: boolean,
    maxRetry?: number,
    maxDelay?: number,
  ) => void;
  connect: () => void;
  connected: () => boolean;
  disconnect: () => void;
  subscribe: (tokens: number[]) => number[];
  setMode: (mode: "ltp" | "quote" | "full", tokens: number[]) => number[];
  on: (event: string, listener: (...args: unknown[]) => void) => void;
};

type KiteSdkModule = {
  KiteConnect: new (params: { api_key: string }) => KiteConnectInstance;
  KiteTicker: new (params: {
    api_key: string;
    access_token: string;
    reconnect?: boolean;
    max_retry?: number;
    max_delay?: number;
  }) => KiteTickerInstance;
};

// Official Kite Connect index symbols and instrument tokens.
const STATIC_KITE_INDICES: Record<
  string,
  { exchange: "NSE" | "BSE"; tradingsymbol: string; token: number }
> = {
  NIFTY: { exchange: "NSE", tradingsymbol: "NIFTY 50", token: 256265 },
  BANKNIFTY: { exchange: "NSE", tradingsymbol: "NIFTY BANK", token: 260105 },
  FINNIFTY: {
    exchange: "NSE",
    tradingsymbol: "NIFTY FIN SERVICE",
    token: 257801,
  },
  MIDCPNIFTY: {
    exchange: "NSE",
    tradingsymbol: "NIFTY MID SELECT",
    token: 288009,
  },
  NIFTYNEXT50: {
    exchange: "NSE",
    tradingsymbol: "NIFTY NEXT 50",
    token: 270857,
  },
  INDIAVIX: { exchange: "NSE", tradingsymbol: "INDIA VIX", token: 264969 },
  SENSEX: { exchange: "BSE", tradingsymbol: "SENSEX", token: 265 },
  BANKEX: { exchange: "BSE", tradingsymbol: "BANKEX", token: 274441 },
};

const KITE_TF_MAP: Record<
  string,
  { interval: string; lookbackDays: number; limit: number }
> = {
  "1m": { interval: "minute", lookbackDays: 5, limit: 360 },
  "3m": { interval: "3minute", lookbackDays: 7, limit: 360 },
  "5m": { interval: "5minute", lookbackDays: 20, limit: 400 },
  "15m": { interval: "15minute", lookbackDays: 35, limit: 360 },
  "30m": { interval: "30minute", lookbackDays: 60, limit: 360 },
  "1h": { interval: "60minute", lookbackDays: 120, limit: 360 },
  "1D": { interval: "day", lookbackDays: 500, limit: 365 },
};

const symbolToToken = new Map<string, number>();
const tokenToSymbol = new Map<number, string>();
const liveTickCache = new Map<string, KiteLiveTick>();
const tickListeners = new Set<TickListener>();
const subscribedTokens = new Set<number>();
const pendingTokens = new Set<number>();
const instrumentDumpCache = new Map<
  string,
  { ts: number; map: Map<string, number> }
>();

let sdkPromise: Promise<KiteSdkModule | null> | null = null;
let kcInstance: KiteConnectInstance | null = null;
let kcCredKey = "";
let tickerInstance: KiteTickerInstance | null = null;
let tickerCredKey = "";
let tickerConnected = false;
let tickerStarting = false;
let authBlockedUntil = 0;
let wsBlockedUntil = 0;
let lastTickAt: string | null = null;
let lastError: string | null = null;
let runtimeAccessToken = "";
const envFallback: {
  apiKey: string;
  apiSecret: string;
  accessToken: string;
} = { apiKey: "", apiSecret: "", accessToken: "" };
let runtimeUserMeta: {
  userName: string | null;
  userId: string | null;
  loginTime: string | null;
} = { userName: null, userId: null, loginTime: null };

for (const [sym, meta] of Object.entries(STATIC_KITE_INDICES)) {
  symbolToToken.set(sym, meta.token);
  tokenToSymbol.set(meta.token, sym);
}

function cleanEnvValue(raw: unknown): string {
  return String(raw || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .trim();
}

function scrubError(msg: string): string {
  let out = String(msg || "").trim();
  for (const secret of [getApiSecret(), getAccessToken()]) {
    if (secret && secret.length >= 6) {
      out = out.split(secret).join("[redacted]");
    }
  }
  return out.slice(0, 240);
}

export function setKiteEnvFallbacks(values: {
  apiKey?: string;
  apiSecret?: string;
  accessToken?: string;
}): void {
  if (values.apiKey !== undefined)
    envFallback.apiKey = cleanEnvValue(values.apiKey);
  if (values.apiSecret !== undefined)
    envFallback.apiSecret = cleanEnvValue(values.apiSecret);
  if (values.accessToken !== undefined)
    envFallback.accessToken = cleanEnvValue(values.accessToken);
  syncCredentialEpoch();
}

export function restoreKiteRuntimeSession(
  accessToken: string,
  meta?: {
    userName?: string | null;
    userId?: string | null;
    loginTime?: string | null;
  },
): void {
  const clean = cleanEnvValue(accessToken);
  if (clean.length < 10) return;
  if (runtimeAccessToken === clean) return;
  runtimeAccessToken = clean;
  runtimeUserMeta = {
    userName: meta?.userName ? String(meta.userName) : null,
    userId: meta?.userId ? String(meta.userId) : null,
    loginTime: meta?.loginTime ? String(meta.loginTime) : null,
  };
  authBlockedUntil = 0;
  wsBlockedUntil = 0;
  lastError = null;
  kcInstance = null;
  kcCredKey = "";
}

function getApiKey(): string {
  return cleanEnvValue(process.env["KITE_API_KEY"]) || envFallback.apiKey;
}

function getApiSecret(): string {
  return cleanEnvValue(process.env["KITE_API_SECRET"]) || envFallback.apiSecret;
}

function getAccessToken(): string {
  return (
    runtimeAccessToken ||
    cleanEnvValue(process.env["KITE_ACCESS_TOKEN"]) ||
    envFallback.accessToken
  );
}

function getCredKey(): string {
  const apiKey = getApiKey();
  const accessToken = getAccessToken();
  if (!apiKey || !accessToken) return "";
  return `${apiKey}:${accessToken}`;
}

function syncCredentialEpoch(): void {
  const key = getCredKey();
  if (kcCredKey && key && key !== kcCredKey) {
    authBlockedUntil = 0;
    wsBlockedUntil = 0;
    lastError = null;
    kcInstance = null;
    kcCredKey = key;
  }
}

export function hasKiteApiKey(): boolean {
  return getApiKey().length >= 6;
}

export function hasKiteApiSecret(): boolean {
  return getApiSecret().length >= 6;
}

export function isKiteConfigured(): boolean {
  syncCredentialEpoch();
  const apiKey = getApiKey();
  const accessToken = getAccessToken();
  if (apiKey.length < 6 || accessToken.length < 10) return false;
  return Date.now() >= authBlockedUntil;
}

export function getKiteLoginUrl(): string | null {
  const apiKey = getApiKey();
  if (apiKey.length < 6) return null;
  return `https://kite.zerodha.com/connect/login?v=3&api_key=${encodeURIComponent(apiKey)}`;
}

export function extractKiteRequestToken(input: string): string | null {
  const raw = String(input || "").trim();
  if (!raw) return null;
  let token = raw;
  if (raw.includes("://") || raw.includes("request_token=")) {
    try {
      const normalized = raw.includes("://")
        ? raw
        : `https://placeholder.local/?${raw.replace(/^\?/, "")}`;
      const parsed = new URL(normalized);
      token = parsed.searchParams.get("request_token") || "";
    } catch {
      const m = raw.match(/[?&]request_token=([A-Za-z0-9._-]{8,128})/);
      token = m?.[1] || "";
    }
  }
  token = token.trim();
  return /^[A-Za-z0-9._-]{8,128}$/.test(token) ? token : null;
}

export function clearRuntimeKiteAccessToken(): void {
  runtimeAccessToken = "";
  runtimeUserMeta = { userName: null, userId: null, loginTime: null };
  kcInstance = null;
  kcCredKey = "";
  tickerConnected = false;
  subscribedTokens.clear();
  pendingTokens.clear();
  if (tickerInstance) {
    try {
      tickerInstance.disconnect();
    } catch {
      // ignore disconnect error
    }
    tickerInstance = null;
    tickerCredKey = "";
  }
}

export async function exchangeKiteRequestToken(input: string): Promise<{
  ok: boolean;
  accessToken?: string;
  userName?: string | null;
  userId?: string | null;
  loginTime?: string | null;
  error?: string;
}> {
  const apiKey = getApiKey();
  const apiSecret = getApiSecret();
  if (apiKey.length < 6 || apiSecret.length < 6) {
    lastError =
      "KITE_API_KEY and KITE_API_SECRET must be set in server secrets.";
    return {
      ok: false,
      error: lastError,
    };
  }
  const requestToken = extractKiteRequestToken(input);
  if (!requestToken) {
    lastError =
      "Invalid request_token. Paste the request_token or full redirect URL from Zerodha login.";
    return {
      ok: false,
      error: lastError,
    };
  }
  const sdk = await loadSdk();
  if (!sdk) {
    lastError = "Official kiteconnect SDK is unavailable on this server.";
    return {
      ok: false,
      error: lastError,
    };
  }
  try {
    const client = new sdk.KiteConnect({ api_key: apiKey });
    const session = await client.generateSession(requestToken, apiSecret);
    const accessToken = cleanEnvValue(session?.access_token);
    if (!accessToken || accessToken.length < 10) {
      lastError = "Zerodha did not return a valid access token.";
      return {
        ok: false,
        error: lastError,
      };
    }
    runtimeAccessToken = accessToken;
    runtimeUserMeta = {
      userName: session?.user_name ? String(session.user_name) : null,
      userId: session?.user_id ? String(session.user_id) : null,
      loginTime: session?.login_time
        ? String(session.login_time)
        : new Date().toISOString(),
    };
    client.setAccessToken(accessToken);
    kcInstance = client;
    kcCredKey = `${apiKey}:${accessToken}`;
    authBlockedUntil = 0;
    wsBlockedUntil = 0;
    lastError = null;
    void ensureKiteTicker(
      Object.values(STATIC_KITE_INDICES).map((m) => m.token),
    );
    return { ok: true, accessToken, ...runtimeUserMeta };
  } catch (err) {
    const msg =
      err && typeof err === "object" && "message" in err
        ? String((err as { message?: unknown }).message || "")
        : "";
    lastError = scrubError(
      msg ||
        "Zerodha session exchange failed. Check KITE_API_KEY, KITE_API_SECRET, and request_token.",
    );
    return {
      ok: false,
      error: lastError,
    };
  }
}

export function getKiteFeedStatus() {
  syncCredentialEpoch();
  const hasApiKey = hasKiteApiKey();
  const hasApiSecret = hasKiteApiSecret();
  const hasAccessToken = getAccessToken().length >= 10;
  const authHealthy =
    hasApiKey && hasAccessToken && Date.now() >= authBlockedUntil;
  return {
    provider: authHealthy ? "Kite" : null,
    configured: hasApiKey && (hasApiSecret || hasAccessToken),
    hasApiKey,
    hasApiSecret,
    hasAccessToken,
    authHealthy,
    needsDailyLogin: hasApiKey && hasApiSecret && !authHealthy,
    connected: tickerConnected,
    subscribedCount: subscribedTokens.size,
    lastTickAt,
    lastError: authHealthy ? null : lastError,
    userName: authHealthy ? runtimeUserMeta.userName : null,
    userId: authHealthy ? runtimeUserMeta.userId : null,
    loginTime: authHealthy ? runtimeUserMeta.loginTime : null,
  };
}

function noteKiteError(err: unknown) {
  const obj = (err && typeof err === "object" ? err : {}) as {
    status?: number;
    statusCode?: number;
    error_type?: string;
    message?: string;
    response?: { status?: number };
  };
  const code = Number(
    obj.status ?? obj.statusCode ?? obj.response?.status ?? 0,
  );
  const errorType = String(obj.error_type || "").toLowerCase();
  const message = String(obj.message || "").toLowerCase();

  if (
    code === 401 ||
    code === 403 ||
    errorType.includes("token") ||
    errorType.includes("permission") ||
    message.includes("incorrect `api_key` or `access_token`") ||
    message.includes("invalid token") ||
    message.includes("403")
  ) {
    // Pause calls when the daily Kite access token expires or is invalid; resets automatically when token changes
    authBlockedUntil = Date.now() + 60 * 60 * 1000;
    tickerConnected = false;
    lastError = scrubError(
      String(
        obj.message ||
          "Zerodha access token expired or invalid. Please log in again.",
      ),
    );
  } else if (code === 429 || errorType.includes("rate")) {
    authBlockedUntil = Date.now() + 20 * 1000;
    lastError = "Zerodha API rate limit hit; retrying shortly.";
  } else if (obj.message) {
    lastError = scrubError(String(obj.message));
  }
}

async function loadSdk(): Promise<KiteSdkModule | null> {
  if (process.env["VITEST"]) return null;
  if (!sdkPromise) {
    sdkPromise = import("kiteconnect")
      .then((mod) => {
        const resolved = ((mod as { default?: unknown }).default ??
          mod) as KiteSdkModule;
        const ok =
          resolved &&
          typeof resolved.KiteConnect === "function" &&
          typeof resolved.KiteTicker === "function";
        if (!ok) {
          sdkPromise = null;
          return null;
        }
        return resolved;
      })
      .catch(() => {
        sdkPromise = null;
        return null;
      });
  }
  return sdkPromise;
}

async function getKiteClient(): Promise<KiteConnectInstance | null> {
  if (!isKiteConfigured()) return null;
  const sdk = await loadSdk();
  if (!sdk) return null;
  const key = getCredKey();
  if (!key) return null;
  if (!kcInstance || kcCredKey !== key) {
    const client = new sdk.KiteConnect({ api_key: getApiKey() });
    client.setAccessToken(getAccessToken());
    kcInstance = client;
    kcCredKey = key;
    authBlockedUntil = 0;
  }
  return kcInstance;
}

function isValidSymbolToken(sym: string): boolean {
  return /^[A-Z0-9.&_-]{1,24}$/.test(sym);
}

function registerTokenMapping(symbol: string, token: number | undefined) {
  const numeric = Number(token);
  if (!symbol || !Number.isInteger(numeric) || numeric <= 0) return;
  symbolToToken.set(symbol, numeric);
  tokenToSymbol.set(numeric, symbol);
}

export function resolveKiteInstrument(
  inst: MarketInstrument,
): KiteInstrumentRef | null {
  if (inst.kind === "OPTION" || inst.kind === "FUTURE") return null;
  const rawSym = String(inst.symbol || "")
    .trim()
    .toUpperCase();
  const cleanSym = rawSym.replace(/\.(NS|BO)$/, "");
  if (!isValidSymbolToken(cleanSym)) return null;

  const staticIdx = STATIC_KITE_INDICES[cleanSym];
  if (staticIdx) {
    registerTokenMapping(cleanSym, staticIdx.token);
    return {
      exchange: staticIdx.exchange,
      tradingsymbol: staticIdx.tradingsymbol,
      quoteKey: `${staticIdx.exchange}:${staticIdx.tradingsymbol}`,
      token: staticIdx.token,
    };
  }

  const exchange: "NSE" | "BSE" =
    inst.exchange === "BSE" || rawSym.endsWith(".BO") ? "BSE" : "NSE";
  const cacheKey = exchange === "BSE" ? rawSym : cleanSym;
  const knownToken = symbolToToken.get(cacheKey) ?? null;
  return {
    exchange,
    tradingsymbol: cleanSym,
    quoteKey: `${exchange}:${cleanSym}`,
    token: knownToken,
  };
}

export function getKiteLiveTick(symbol: string): KiteLiveTick | null {
  const tick = liveTickCache.get(String(symbol || "").toUpperCase());
  if (!tick) return null;
  if (Date.now() - tick.ts > 30_000) return null;
  return tick;
}

export function subscribeKiteTicks(listener: TickListener): () => void {
  tickListeners.add(listener);
  return () => {
    tickListeners.delete(listener);
  };
}

function parseTimestampMs(raw: unknown): number {
  if (raw instanceof Date) {
    const ms = raw.getTime();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  if (typeof raw === "string" && raw) {
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return Date.now();
}

function parseKiteTick(tick: KiteTickRow): KiteLiveTick | null {
  const token = Number(tick?.instrument_token ?? 0);
  if (!Number.isInteger(token) || token <= 0) return null;
  const symbol = tokenToSymbol.get(token);
  if (!symbol) return null;

  const ltp = Number(tick?.last_price ?? 0);
  if (!Number.isFinite(ltp) || ltp <= 0) return null;

  const prev = liveTickCache.get(symbol);
  const ohlc = tick?.ohlc;
  const prevClose = Number(ohlc?.close ?? prev?.prevClose ?? ltp) || ltp;
  const open = Number(ohlc?.open ?? prev?.open ?? ltp) || ltp;
  const high = Math.max(Number(ohlc?.high ?? prev?.high ?? ltp) || ltp, ltp);
  const low = Math.min(Number(ohlc?.low ?? prev?.low ?? ltp) || ltp, ltp);
  const volume = Number(tick?.volume_traded ?? prev?.volume ?? 0);
  const change = +(ltp - prevClose).toFixed(2);
  const changePct =
    prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;
  const ts = parseTimestampMs(
    tick?.exchange_timestamp || tick?.last_trade_time,
  );

  return {
    symbol,
    instrumentToken: token,
    ltp: +ltp.toFixed(2),
    prevClose: +prevClose.toFixed(2),
    open: +open.toFixed(2),
    high: +high.toFixed(2),
    low: +low.toFixed(2),
    change,
    changePct,
    volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
    ts,
  };
}

function flushPendingSubscriptions() {
  if (!tickerInstance || !tickerConnected || pendingTokens.size === 0) return;
  const batch = Array.from(pendingTokens)
    .filter((t) => !subscribedTokens.has(t))
    .slice(0, 200);
  pendingTokens.clear();
  if (!batch.length) return;
  try {
    tickerInstance.subscribe(batch);
    tickerInstance.setMode(tickerInstance.modeFull, batch);
    batch.forEach((t) => subscribedTokens.add(t));
  } catch {
    // ignore incremental subscribe errors
  }
}

export async function ensureKiteTicker(tokens: number[]): Promise<void> {
  if (
    !isKiteConfigured() ||
    process.env["VITEST"] ||
    Date.now() < wsBlockedUntil
  ) {
    return;
  }

  for (const t of tokens) {
    const num = Number(t);
    if (Number.isInteger(num) && num > 0 && !subscribedTokens.has(num)) {
      pendingTokens.add(num);
    }
  }

  const credKey = getCredKey();
  if (tickerInstance && tickerCredKey !== credKey) {
    try {
      tickerInstance.disconnect();
    } catch {
      // ignore disconnect error
    }
    tickerInstance = null;
    tickerConnected = false;
    subscribedTokens.clear();
  }

  if (!tickerInstance && !tickerStarting) {
    tickerStarting = true;
    try {
      const sdk = await loadSdk();
      if (!sdk) {
        tickerStarting = false;
        return;
      }
      const ticker = new sdk.KiteTicker({
        api_key: getApiKey(),
        access_token: getAccessToken(),
        reconnect: true,
        max_retry: 10,
        max_delay: 15,
      });
      ticker.autoReconnect(true, 10, 15);
      tickerInstance = ticker;
      tickerCredKey = credKey;

      for (const meta of Object.values(STATIC_KITE_INDICES)) {
        if (!subscribedTokens.has(meta.token)) pendingTokens.add(meta.token);
      }

      ticker.on("connect", () => {
        tickerConnected = true;
        const initial = Array.from(
          new Set([...subscribedTokens, ...pendingTokens]),
        );
        pendingTokens.clear();
        if (initial.length > 0) {
          try {
            ticker.subscribe(initial);
            ticker.setMode(ticker.modeFull, initial);
            initial.forEach((t) => subscribedTokens.add(t));
          } catch {
            // ignore subscribe error on connect
          }
        }
      });

      ticker.on("ticks", (rawTicks: unknown) => {
        if (!Array.isArray(rawTicks)) return;
        for (const row of rawTicks) {
          if (!row || typeof row !== "object") continue;
          const tick = parseKiteTick(row as KiteTickRow);
          if (!tick) continue;
          liveTickCache.set(tick.symbol, tick);
          lastTickAt = new Date(tick.ts).toISOString();
          for (const listener of tickListeners) {
            try {
              listener(tick);
            } catch {
              // isolate subscriber errors
            }
          }
        }
      });

      ticker.on("close", () => {
        tickerConnected = false;
      });

      ticker.on("noreconnect", () => {
        tickerConnected = false;
        tickerInstance = null;
        wsBlockedUntil = Date.now() + 30_000;
      });

      ticker.on("error", (err: unknown) => {
        tickerConnected = false;
        noteKiteError(err);
        if (Date.now() < authBlockedUntil) {
          try {
            ticker.disconnect();
          } catch {
            // ignore
          }
          tickerInstance = null;
          wsBlockedUntil = authBlockedUntil;
        }
      });

      ticker.connect();
    } catch (err) {
      noteKiteError(err);
      tickerConnected = false;
      tickerInstance = null;
      wsBlockedUntil = Date.now() + 30_000;
    } finally {
      tickerStarting = false;
    }
    return;
  }

  flushPendingSubscriptions();
}

async function resolveKiteToken(
  inst: MarketInstrument,
): Promise<number | null> {
  const ref = resolveKiteInstrument(inst);
  if (!ref) return null;
  if (ref.token) return ref.token;

  const client = await getKiteClient();
  if (!client) return null;

  // Try lightweight LTP lookup first (returns instrument_token quickly without downloading full CSV)
  try {
    const ltpMap = await client.getLTP([ref.quoteKey]);
    const row = ltpMap?.[ref.quoteKey];
    const token = Number(row?.instrument_token ?? 0);
    if (Number.isInteger(token) && token > 0) {
      registerTokenMapping(inst.symbol.toUpperCase(), token);
      return token;
    }
  } catch (err) {
    noteKiteError(err);
  }

  // Fallback to cached exchange instruments dump (refreshed every 24h)
  const cached = instrumentDumpCache.get(ref.exchange);
  if (cached && Date.now() - cached.ts < 24 * 60 * 60 * 1000) {
    const found = cached.map.get(ref.tradingsymbol) ?? null;
    if (found) registerTokenMapping(inst.symbol.toUpperCase(), found);
    return found;
  }

  try {
    const list = await client.getInstruments(ref.exchange);
    const map = new Map<string, number>();
    for (const item of list || []) {
      const sym = String(item.tradingsymbol || "").toUpperCase();
      const token = Number(item.instrument_token ?? 0);
      if (sym && Number.isInteger(token) && token > 0) {
        map.set(sym, token);
      }
    }
    instrumentDumpCache.set(ref.exchange, { ts: Date.now(), map });
    const found = map.get(ref.tradingsymbol) ?? null;
    if (found) registerTokenMapping(inst.symbol.toUpperCase(), found);
    return found;
  } catch (err) {
    noteKiteError(err);
    return null;
  }
}

export async function getKiteQuotes(
  insts: MarketInstrument[],
): Promise<Map<string, Partial<MarketQuote>>> {
  const out = new Map<string, Partial<MarketQuote>>();
  if (!isKiteConfigured() || process.env["VITEST"] || !insts.length) {
    return out;
  }

  const refs: Array<{ inst: MarketInstrument; ref: KiteInstrumentRef }> = [];
  for (const inst of insts) {
    const ref = resolveKiteInstrument(inst);
    if (ref) refs.push({ inst, ref });
  }
  if (!refs.length) return out;

  const needRest: Array<{ inst: MarketInstrument; ref: KiteInstrumentRef }> =
    [];
  const tokensToSub: number[] = [];

  for (const entry of refs) {
    if (entry.ref.token) tokensToSub.push(entry.ref.token);
    const tick = getKiteLiveTick(entry.inst.symbol.toUpperCase());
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
        source: "Kite",
        updatedAt: new Date(tick.ts).toISOString(),
      });
    } else {
      needRest.push(entry);
    }
  }

  if (tokensToSub.length) {
    void ensureKiteTicker(tokensToSub);
  }

  if (!needRest.length) return out;
  const client = await getKiteClient();
  if (!client) return out;

  const byQuoteKey = new Map<string, MarketInstrument>();
  for (const entry of needRest) {
    byQuoteKey.set(entry.ref.quoteKey, entry.inst);
  }

  const keys = Array.from(byQuoteKey.keys());
  const chunks: string[][] = [];
  for (let i = 0; i < keys.length; i += 200) {
    chunks.push(keys.slice(i, i + 200));
  }

  const newlyDiscoveredTokens: number[] = [];
  for (const chunk of chunks) {
    try {
      const data = await Promise.race([
        client.getQuote(chunk),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2600)),
      ]);
      if (!data || typeof data !== "object") continue;

      for (const [quoteKey, row] of Object.entries(data)) {
        const inst = byQuoteKey.get(quoteKey);
        if (!inst || !row) continue;
        const ltp = Number(row.last_price ?? 0);
        if (!Number.isFinite(ltp) || ltp <= 0) continue;

        const token = Number(row.instrument_token ?? 0);
        if (Number.isInteger(token) && token > 0) {
          registerTokenMapping(inst.symbol.toUpperCase(), token);
          newlyDiscoveredTokens.push(token);
        }

        const ohlc = row.ohlc || {};
        const prevClose =
          Number(ohlc.close ?? 0) > 0 ? Number(ohlc.close) : ltp;
        const change = +(ltp - prevClose).toFixed(2);
        const changePct =
          prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;
        const updatedMs = parseTimestampMs(
          row.last_trade_time || row.timestamp,
        );

        out.set(inst.symbol, {
          ltp: +ltp.toFixed(2),
          prevClose: +prevClose.toFixed(2),
          open: +(Number(ohlc.open) || ltp).toFixed(2),
          high: +Math.max(Number(ohlc.high) || ltp, ltp).toFixed(2),
          low: +Math.min(Number(ohlc.low) || ltp, ltp).toFixed(2),
          change,
          changePct,
          volume: Number(row.volume ?? 0) || 0,
          source: "Kite",
          updatedAt: new Date(updatedMs).toISOString(),
        });
        lastTickAt = new Date(updatedMs).toISOString();
      }
    } catch (err) {
      noteKiteError(err);
    }
  }

  if (newlyDiscoveredTokens.length) {
    void ensureKiteTicker(newlyDiscoveredTokens);
  }

  return out;
}

function formatKiteDateIst(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value || "00";
  const hr = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")} ${hr}:${get("minute")}:${get("second")}`;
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

export async function getKiteCandles(
  inst: MarketInstrument,
  tf = "5m",
  marketStatus: "LIVE" | "CLOSED" = "CLOSED",
): Promise<{ quote: MarketQuote; candles: MarketCandle[] } | null> {
  if (!isKiteConfigured() || process.env["VITEST"]) return null;
  const token = await resolveKiteToken(inst);
  if (!token) return null;

  const client = await getKiteClient();
  if (!client) return null;

  const cfg = KITE_TF_MAP[tf] ?? KITE_TF_MAP["5m"]!;
  const now = new Date();
  const fromDate = formatKiteDateIst(
    new Date(now.getTime() - cfg.lookbackDays * 86_400_000),
  );
  const toDate = formatKiteDateIst(now);

  try {
    const rows = await Promise.race([
      client.getHistoricalData(token, cfg.interval, fromDate, toDate),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
    ]);
    if (!Array.isArray(rows) || rows.length < 15) return null;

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

    for (const row of rows) {
      const ms = parseTimestampMs(row?.date);
      const o = Number(row?.open);
      const h = Number(row?.high);
      const l = Number(row?.low);
      const c = Number(row?.close);
      const v = Number(row?.volume ?? 0);
      if (
        !Number.isFinite(ms) ||
        ![o, h, l, c].every((n) => Number.isFinite(n) && n > 0)
      ) {
        continue;
      }
      const sec = Math.floor(ms / 1000);
      dedup.set(sec, {
        time: sec,
        open: +o.toFixed(2),
        high: +Math.max(o, h, l, c).toFixed(2),
        low: +Math.min(o, h, l, c).toFixed(2),
        close: +c.toFixed(2),
        volume: Number.isFinite(v) && v >= 0 ? Math.round(v) : 0,
      });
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

    const liveTick = getKiteLiveTick(inst.symbol.toUpperCase());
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
      high: +Math.max(high, ltp).toFixed(2),
      low: +Math.min(low, ltp).toFixed(2),
      change,
      changePct,
      volume,
      source: "Kite",
      marketStatus,
      updatedAt: new Date(liveTick?.ts ?? Date.now()).toISOString(),
    };

    void ensureKiteTicker([token]);

    return { quote, candles };
  } catch (err) {
    noteKiteError(err);
    return null;
  }
}
