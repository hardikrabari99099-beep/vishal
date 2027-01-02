// Server-side port of the original FastAPI backend (backend/server.py).
// Data lives in public.docs (one JSON document per row, grouped by collection).
// Only imported dynamically from src/routes/api/$.ts so it never reaches the browser.
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path, { join as pathJoin } from "node:path";
import { Readable } from "node:stream";
import firebaseConfig from "../../firebase-applet-config.json";
import { DEFAULT_SETTINGS } from "../lib/default-settings";
import { DEFAULT_PLANS } from "../lib/default-plans";
import { utrLast4 } from "../lib/trust";
import {
  CHALLENGE_SIMULATED_CAPITAL,
  DEFAULT_FUNDING_PRODUCTS,
  MAX_CLASSIC_POINTS_TRADES_PER_DAY,
  PRODUCT_TYPES,
  computeAccountRiskSnapshot,
  computeTradePoints,
  countTradesUsedOnDay,
  getAccountProductType,
  getIstDateKey,
  isClassicProduct,
  normalizeConsistencyRulePct,
  normalizeFundingProductsConfig,
  resolveAccountMaxTradesPerDay,
  resolveClassicTargetPoints,
  resolveFundingProductSelection,
} from "../lib/funding-products";
import { evaluateAccountRisk, evaluateAccountsBatch } from "./risk-engine";
import {
  closeRazorpayQr,
  createRazorpayOrder,
  createRazorpayQr,
  extractRazorpayError,
  extractRazorpayQrPayload,
  fetchRazorpayOrderPayments,
  fetchRazorpayQrImageSafely,
  fetchRazorpayQrPayments,
  getRazorpayCredentials,
  hasValidRazorpayKeys,
  isAllowedRazorpayImageUrl,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from "./razorpay-client";

const LEAGUE_FEE_EXISTING = 999.0;
const LEAGUE_FEE_NEW = 1499.0;
const ADMIN_HASH =
  "d497e6b1cb17bc18251fe5d27f3fcf7b:8f948b915c0764cb27cc9e129ee20b16e0e25cbdc637f49b24fc3a8e5c8822b6eb466656890cd351bbf0d60adb8870f8805384c80e05adc1464791f35b00e62c";
const ADMIN_USER_HASH =
  "ab0022e2a2a1b51bfaf7db2b216ba4d6:353b39f95c6be3c7aa470251e3cc33d16b3c84850f9b6be276cf584a7246fb1a385f2fb79c86488d8f828377b160354e33915427134e71eac1519d779d185a94";

class HttpError extends Error {
  constructor(status, detail, extra = null) {
    super(typeof detail === "string" ? detail : "error");
    this.name = "HttpError";
    this.status = status;
    this.detail = detail;
    this.extra = extra;
  }
}
const fail = (status, detail, extra = null) => {
  throw new HttpError(status, detail, extra);
};
const now = () => new Date().toISOString();
const isNetlifyRuntime = () => {
  if (process.env["VITEST"]) return false;
  if (process.env["RENDER_SERVICE_ID"] || process.env["RENDER"]) return false;
  return Boolean(
    process.env["NETLIFY"] === "true" && process.env["NETLIFY_DB_URL"],
  );
};
const uuid = () => crypto.randomUUID();
const json = (data, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(data ?? null), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store, no-cache, must-revalidate",
      ...extraHeaders,
    },
  });

const publicJson = (
  request,
  data,
  extraHeaders = {},
  { maxAge = 30, swr = 120 } = {},
) => {
  const bodyStr = JSON.stringify(data ?? null);
  const urlObj = new URL(request.url);
  const reqCacheControl = (
    request.headers.get("cache-control") || ""
  ).toLowerCase();
  const bypassCache =
    urlObj.searchParams.has("_refresh") ||
    urlObj.searchParams.has("_t") ||
    reqCacheControl.includes("no-cache") ||
    reqCacheControl.includes("no-store");
  const digest = createHash("sha1")
    .update(bodyStr)
    .digest("base64url")
    .slice(0, 16);
  const etag = `W/"v${runtimeState.syncVersion}-${digest}"`;
  const cacheControl = bypassCache
    ? "no-store, no-cache, must-revalidate"
    : `public, max-age=${maxAge}, stale-while-revalidate=${swr}`;
  const ifNoneMatch = request.headers.get("if-none-match");
  if (!bypassCache && ifNoneMatch && ifNoneMatch === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        etag,
        "cache-control": cacheControl,
        ...extraHeaders,
      },
    });
  }
  return new Response(bodyStr, {
    status: 200,
    headers: {
      "content-type": "application/json",
      etag,
      "cache-control": cacheControl,
      ...extraHeaders,
    },
  });
};

// ---------- real-time admin -> website sync bus + shared runtime state ----------
const GLOBAL_STORE_KEY = "__indifundedRuntimeStore";
const runtimeState =
  globalThis[GLOBAL_STORE_KEY] ||
  (globalThis[GLOBAL_STORE_KEY] = {
    syncVersion: Date.now(),
    syncUpdatedAt: new Date().toISOString(),
    syncSubscribers: new Set(),
    memoryCollections: new Map(),
    pendingMediaUploads: new Map(),
    memorySeeded: false,
    localHydrated: false,
    lastHydratedMtimeMs: 0,
    envFileCache: null,
    dbCache: {
      all: new Map(),
      doc: new Map(),
      field: new Map(),
      inFlightAll: new Map(),
      inFlightDoc: new Map(),
      inFlightField: new Map(),
    },
    authTokenCache: new Map(),
    supabaseProbeInFlight: null,
    recentApiErrors: [],
    lastStorageMode: "unknown",
  });

function getDbCache() {
  if (!runtimeState.dbCache) {
    runtimeState.dbCache = {
      all: new Map(),
      doc: new Map(),
      field: new Map(),
      inFlightAll: new Map(),
      inFlightDoc: new Map(),
      inFlightField: new Map(),
    };
  }
  return runtimeState.dbCache;
}

export function clearServerDbCache(collection = null) {
  const cache = getDbCache();
  if (!collection) {
    cache.all.clear();
    cache.doc.clear();
    cache.field.clear();
    cache.inFlightAll.clear();
    cache.inFlightDoc.clear();
    cache.inFlightField.clear();
    return;
  }
  const colMatch = `:${collection}:`;
  const colSuffix = `:${collection}`;
  for (const k of cache.all.keys()) {
    if (k.endsWith(colSuffix)) cache.all.delete(k);
  }
  for (const k of cache.doc.keys()) {
    if (k.includes(colMatch)) cache.doc.delete(k);
  }
  for (const k of cache.field.keys()) {
    if (k.includes(colMatch)) cache.field.delete(k);
  }
}

const syncSubscribers = runtimeState.syncSubscribers;
function bumpSync(scope = "all") {
  runtimeState.syncVersion = Math.max(runtimeState.syncVersion + 1, Date.now());
  runtimeState.syncUpdatedAt = new Date().toISOString();
  const payload = JSON.stringify({
    version: runtimeState.syncVersion,
    scope,
    updated_at: runtimeState.syncUpdatedAt,
  });
  for (const listener of syncSubscribers) {
    try {
      listener(payload);
    } catch {
      syncSubscribers.delete(listener);
    }
  }
}

function loadLocalEnvVars() {
  const loaded = {};
  if (!process.env["VITEST"]) {
    let sig = "";
    for (const fileName of [".env", ".env.local"]) {
      try {
        const p = path.resolve(process.cwd(), fileName);
        if (fs.existsSync(p)) {
          sig += `${fileName}:${fs.statSync(p).mtimeMs};`;
        }
      } catch {
        // ignore stat errors
      }
    }
    if (runtimeState.envFileCache && runtimeState.envFileMtimeSig === sig) {
      return runtimeState.envFileCache;
    }
    for (const fileName of [".env", ".env.local"]) {
      try {
        const p = path.resolve(process.cwd(), fileName);
        if (!fs.existsSync(p)) continue;
        const raw = fs.readFileSync(p, "utf8");
        for (const line of raw.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const eq = trimmed.indexOf("=");
          if (eq <= 0) continue;
          const key = trimmed.slice(0, eq).trim();
          let val = trimmed.slice(eq + 1).trim();
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }
          if (key && val) loaded[key] = val;
        }
      } catch {
        // ignore unreadable env files
      }
    }
    runtimeState.envFileMtimeSig = sig;
    runtimeState.envFileCache = loaded;
  } else {
    runtimeState.envFileCache = loaded;
  }
  return loaded;
}

function env(name) {
  const direct = process.env[name];
  if (direct !== undefined && String(direct).trim() !== "")
    return String(direct);
  const fallback = loadLocalEnvVars()[name];
  return fallback || "";
}

// Supabase's new "secret key" (sb_secret_...) replaces the legacy service_role key.
// SUPABASE_SECRET_KEY is preferred; SUPABASE_SERVICE_ROLE_KEY still works for older setups.
// SERVER-SIDE ONLY: this value must never be sent to the browser or logged.
const supabaseSecretKey = () =>
  env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");

// Strict external-DB mode on hosted deployments (Render / Netlify) unless overridden.
const isProductionRuntime = () =>
  !process.env["VITEST"] &&
  (Boolean(process.env["RENDER"]) || Boolean(process.env["NETLIFY"]));

// Local snapshot/in-memory store works in dev, tests, and standalone Node builds,
// unless ALLOW_MEMORY_STORE=false or hosted on Render/Netlify without ALLOW_MEMORY_STORE=true.
const allowMemoryStore = () =>
  env("ALLOW_MEMORY_STORE") !== "false" &&
  (!isProductionRuntime() || env("ALLOW_MEMORY_STORE") === "true");

// Returns null when Supabase is configured correctly, "not_configured" when nothing is set,
// or a short human-readable problem. Never includes key values.
function supabaseConfigProblem() {
  const url = env("SUPABASE_URL");
  const key = supabaseSecretKey();
  if (!url && !key) return "not_configured";
  if (!url) return "SUPABASE_URL is missing";
  if (!key) return "SUPABASE_SECRET_KEY is missing";
  if (key.startsWith("sb_publishable_"))
    return "SUPABASE_SECRET_KEY contains the publishable key; the server needs the secret key";
  if (!key.startsWith("sb_secret_") && !key.startsWith("eyJ"))
    return "SUPABASE_SECRET_KEY does not look like a Supabase secret key";
  return null;
}

// Used in production when no real database is available: every data call fails clearly
// instead of silently writing to temporary memory.
function unavailableStore(reason) {
  const f = async () => {
    console.error(`[store] Database unavailable: ${reason}`);
    fail(503, "Service temporarily unavailable: database is not configured.");
  };
  return { all: f, get: f, put: f, del: f, delAll: f, findOne: f };
}

// ---------- in-memory fallback store (development/tests only; blocked in production, see allowMemoryStore) ----------
const MEMORY_COLLECTIONS = runtimeState.memoryCollections;
function ensureMemorySeeded() {
  if (runtimeState.memorySeeded) return;
  runtimeState.memorySeeded = true;
  const col = (name, items) => {
    const m = new Map();
    for (const item of items) m.set(String(item.id), item);
    MEMORY_COLLECTIONS.set(name, m);
  };
  col("plans", DEFAULT_PLANS);
  col("coupons", [
    {
      id: "coupon-welcome10",
      code: "WELCOME10",
      discount_percent: 10,
      active: true,
      description: "10% off — welcome to IndiFunded",
      max_uses: null,
      used_count: 0,
      expires_at: null,
      created_at: "2026-01-01T00:00:00+00:00",
    },
    {
      id: "coupon-launch20",
      code: "LAUNCH20",
      discount_percent: 20,
      active: true,
      description: "20% launch discount",
      max_uses: 500,
      used_count: 0,
      expires_at: null,
      created_at: "2026-01-01T00:00:00+00:00",
    },
    {
      id: "coupon-trader5",
      code: "TRADER5",
      discount_percent: 5,
      active: true,
      description: "5% off for community traders",
      max_uses: null,
      used_count: 0,
      expires_at: null,
      created_at: "2026-01-01T00:00:00+00:00",
    },
  ]);
  col("certificates", [
    {
      id: "cert-seed",
      certificate_code: "IF-CERT-1001",
      payout_id: "PO-1001",
      image_url: "/certificates/cert-1.png",
      trader_name: "Vivek Raut",
      amount: 6700,
      plan: "Starter",
      account_size: 100000,
      payout_date: "09/05/2026",
      order: 1,
      visible: true,
      created_at: "2026-01-01T00:00:00+00:00",
    },
  ]);
  col("blogs", [
    {
      id: "blog-1",
      slug: "turn-small-investment-into-profitable-trading",
      title:
        "Unlock Your Potential: Turn a Small Investment into a Profitable Trading Venture",
      excerpt:
        "Trading can seem intimidating, especially when considering the challenge fees for a funded account. But with the right approach, a small investment goes a long way.",
      content:
        "Trading can seem intimidating, especially when considering the challenge fees for a funded account. However, it's important to understand the long-term upside. At IndiFunded, a one-time challenge fee unlocks access to accounts of up to ₹5,00,000 with 70% profit sharing. Start small, prove your discipline, and scale systematically.\n\n**Why it works**\n- Capital efficiency: you keep 70% of profits without risking your own capital beyond the challenge fee.\n- Risk discipline: hard drawdown rules train you to protect capital.\n- Scaling: passing traders see account increments every 2 months up to ₹5L.",
      cover_image:
        "https://images.unsplash.com/photo-1642790595397-7047dc98fa72?w=1200",
      author: "IndiFunded Team",
      published: true,
      created_at: "2026-01-03T00:00:00+00:00",
    },
    {
      id: "blog-2",
      slug: "rise-of-indifunded-indian-trading",
      title:
        "Uncovering the Rise of IndiFunded: A New Player in the Indian Trading Scene",
      excerpt:
        "As India's financial sector expands, traders need platforms built for NSE/BSE. Here's why IndiFunded is changing the game.",
      content:
        "In today's fast-paced trading landscape, the right platform can make all the difference for traders. As India's financial sector expands, IndiFunded has emerged as India's 1st prop trading firm tailored to NSE stocks, BankNifty, Nifty50 and F&O segments.\n\n**What sets us apart**\n- Rupee-denominated accounts\n- Payouts within 24 hours\n- Integration with Zerodha, Angel One, Dhan, Upstox\n- A community of Indian traders",
      cover_image:
        "https://images.unsplash.com/photo-1559526324-4b87b5e36e44?w=1200",
      author: "IndiFunded Team",
      published: true,
      created_at: "2026-01-02T00:00:00+00:00",
    },
    {
      id: "blog-3",
      slug: "strategies-for-maximizing-profits",
      title: "Strategies for Maximizing Profits with Funded Trading Accounts",
      excerpt:
        "Fresh methods to boost profits while keeping risk tight. A playbook from IndiFunded's top traders.",
      content:
        "Traders constantly seek methods to boost profits while keeping risk tight. Here are three proven strategies from our funded traders:\n\n1. **Plan your trading day**: pre-market prep beats reactive trading.\n2. **Respect the loss cap**: 20% max loss isn't a target, it's a guardrail — stay well under it.\n3. **Let winners run**: 70% profit accuracy requires fewer losers, not more winners.",
      cover_image:
        "https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=1200",
      author: "IndiFunded Team",
      published: true,
      created_at: "2026-01-01T00:00:00+00:00",
    },
  ]);
  col("users", [
    {
      id: "trader-seed-1",
      email: "rahul.chouhan@example.in",
      name: "Rahul Chouhan",
      phone: "+91 98201 44120",
      apk_username: "rahul.chouhan@example.in",
      apk_password: "RAHUL@1234",
      login_password: "RAHUL@1234",
      kyc: {
        full_name: "Rahul Chouhan",
        pan: "ABCDE1234F",
        status: "submitted",
        submitted_at: "2026-02-01T10:00:00+00:00",
      },
      created_at: "2026-01-15T09:30:00+00:00",
    },
    {
      id: "trader-seed-2",
      email: "priya.sharma@example.in",
      name: "Priya Sharma",
      phone: "+91 98765 21098",
      apk_username: "priya.sharma@example.in",
      apk_password: "PRIYA@1234",
      login_password: "PRIYA@1234",
      kyc: {},
      created_at: "2026-01-20T11:15:00+00:00",
    },
  ]);
  col("trader_accounts", [
    {
      id: "acct-seed-1",
      account_number: "IF-FD-1001",
      user_id: "trader-seed-1",
      user_email: "rahul.chouhan@example.in",
      plan_name: "Pro",
      account_type: "Funded",
      starting_capital: 300000,
      balance: 318450,
      available_margin: 318450,
      used_margin: 0,
      realized_pnl: 18450,
      profit_split: 70,
      max_loss_limit: 20,
      trades_per_day: 5,
      status: "Funded",
      note: "Seeded funded account",
      created_at: "2026-01-16T10:00:00+00:00",
      updated_at: "2026-01-16T10:00:00+00:00",
    },
    {
      id: "acct-seed-2",
      account_number: "IF-CH-1002",
      user_id: "trader-seed-2",
      user_email: "priya.sharma@example.in",
      plan_name: "Standard",
      account_type: "Challenge",
      starting_capital: 200000,
      balance: 200000,
      available_margin: 200000,
      used_margin: 0,
      realized_pnl: 0,
      profit_split: 70,
      max_loss_limit: 20,
      trades_per_day: 3,
      status: "Active",
      note: "Seeded challenge account",
      created_at: "2026-01-21T09:30:00+00:00",
      updated_at: "2026-01-21T09:30:00+00:00",
    },
  ]);
}
function resolveDataDir() {
  const explicit = process.env["INDIFUNDED_DATA_DIR"];
  if (explicit) return path.resolve(explicit);
  let cur = process.cwd();
  for (let i = 0; i < 4; i++) {
    if (
      fs.existsSync(path.join(cur, ".indifunded-store.local")) ||
      fs.existsSync(path.join(cur, "package.json"))
    ) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return process.cwd();
}

function getLocalStorePaths() {
  const customStore = process.env["INDIFUNDED_STORE_FILE"];
  const dir = customStore
    ? path.dirname(path.resolve(customStore))
    : resolveDataDir();
  const authPath = customStore
    ? path.resolve(customStore)
    : path.join(dir, ".indifunded-store.local");
  return {
    emailPath: path.join(dir, ".indifunded-email.local"),
    authPath,
    authBackupPath: `${authPath}.bak`,
    mediaDir: path.join(dir, ".indifunded-media"),
  };
}

function localPersistenceDisabled() {
  return Boolean(
    process.env["VITEST"] && !process.env["INDIFUNDED_STORE_FILE"],
  );
}

function sanitizeMediaKey(id) {
  return String(id || "").replace(/[^a-zA-Z0-9_-]/g, "");
}
const MEDIA_EXT_TO_MIME = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
const MEDIA_MIME_TO_EXT = {
  "video/mp4": "mp4",
  "video/x-m4v": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
function normalizeMediaMime(rawType, filename = "") {
  const base = String(rawType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (base === "video/x-m4v") return "video/mp4";
  if (base === "image/jpg") return "image/jpeg";
  if (MEDIA_MIME_TO_EXT[base]) return base;
  const ext = String(filename || "")
    .split(".")
    .pop()
    ?.toLowerCase();
  return (ext && MEDIA_EXT_TO_MIME[ext]) || "";
}
function readLocalMediaAsset(id) {
  if (localPersistenceDisabled()) return null;
  const safe = sanitizeMediaKey(id);
  if (!safe) return null;
  try {
    const { mediaDir } = getLocalStorePaths();
    const filePath = path.join(mediaDir, `${safe}.json`);
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}
function writeLocalMediaAsset(doc) {
  if (localPersistenceDisabled() || !doc || !doc.id) return false;
  const safe = sanitizeMediaKey(doc.id);
  if (!safe) return false;
  try {
    const { mediaDir } = getLocalStorePaths();
    fs.mkdirSync(mediaDir, { recursive: true });
    const filePath = path.join(mediaDir, `${safe}.json`);
    const tmpPath = `${filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(doc), "utf8");
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch {
    return false;
  }
}
function deleteLocalMediaAsset(id) {
  if (localPersistenceDisabled()) return;
  const safe = sanitizeMediaKey(id);
  if (!safe) return;
  try {
    const { mediaDir } = getLocalStorePaths();
    const filePath = path.join(mediaDir, `${safe}.json`);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // ignore
  }
}
function storeMediaChunkLocal(uploadId, index, chunkStr) {
  if (!runtimeState.pendingMediaUploads) {
    runtimeState.pendingMediaUploads = new Map();
  }
  let entry = runtimeState.pendingMediaUploads.get(uploadId);
  if (!entry) {
    entry = { parts: new Map(), updatedAt: Date.now() };
    runtimeState.pendingMediaUploads.set(uploadId, entry);
  }
  entry.parts.set(index, chunkStr);
  entry.updatedAt = Date.now();
  if (!localPersistenceDisabled()) {
    try {
      const { mediaDir } = getLocalStorePaths();
      const chunkDir = path.join(
        mediaDir,
        "chunks",
        sanitizeMediaKey(uploadId),
      );
      fs.mkdirSync(chunkDir, { recursive: true });
      fs.writeFileSync(path.join(chunkDir, `${index}.part`), chunkStr, "utf8");
    } catch {
      // ignore disk chunk cache failure when in-memory store holds it
    }
  }
}
function assembleMediaChunksLocal(uploadId, total) {
  const parts = [];
  const memEntry = runtimeState.pendingMediaUploads?.get(uploadId);
  const { mediaDir } = getLocalStorePaths();
  const chunkDir = path.join(mediaDir, "chunks", sanitizeMediaKey(uploadId));
  for (let i = 0; i < total; i++) {
    let part = memEntry?.parts?.get(i);
    if (!part && !localPersistenceDisabled()) {
      try {
        const partPath = path.join(chunkDir, `${i}.part`);
        if (fs.existsSync(partPath)) part = fs.readFileSync(partPath, "utf8");
      } catch {
        // ignore read error
      }
    }
    if (!part) return null;
    parts.push(part);
  }
  runtimeState.pendingMediaUploads?.delete(uploadId);
  if (!localPersistenceDisabled()) {
    try {
      fs.rmSync(chunkDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
  return parts.join("");
}
function readJsonLocal(filePath, backupPath = "") {
  if (localPersistenceDisabled()) return {};
  const tryParse = (p) => {
    if (!p || !fs.existsSync(p)) return { missing: true, data: null };
    try {
      const raw = fs.readFileSync(p, "utf8");
      if (!raw.trim()) return { corrupt: true, data: null };
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { data: parsed };
      }
      return { corrupt: true, data: null };
    } catch {
      return { corrupt: true, data: null };
    }
  };
  const primary = tryParse(filePath);
  if (primary.data) return primary.data;
  if (backupPath) {
    const backup = tryParse(backupPath);
    if (backup.data) return backup.data;
    if (primary.corrupt || backup.corrupt) return { __corrupt: true };
  }
  if (primary.corrupt) return { __corrupt: true };
  return {};
}
function writeJsonLocal(filePath, data, backupPath = "") {
  if (localPersistenceDisabled()) return;
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const serialized = JSON.stringify(data, null, 2);
    const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, serialized, "utf8");
    fs.renameSync(tmpPath, filePath);
    if (backupPath) {
      try {
        const bakTmp = `${backupPath}.tmp.${process.pid}.${Date.now()}`;
        fs.writeFileSync(bakTmp, serialized, "utf8");
        fs.renameSync(bakTmp, backupPath);
      } catch {
        // ignore backup write errors
      }
    }
    const { authPath } = getLocalStorePaths();
    if (filePath === authPath) {
      try {
        runtimeState.lastHydratedMtimeMs = fs.statSync(filePath).mtimeMs;
      } catch {
        // ignore stat errors
      }
    }
  } catch {
    // ignore read-only disk environments
  }
}
const PERSISTED_LOCAL_COLLECTIONS = [
  "users",
  "local_credentials",
  "certificates",
  "plans",
  "blogs",
  "coupons",
  "weekly_payouts",
  "leaderboard",
  "stories",
  "orders",
  "payout_requests",
  "trader_accounts",
  "fund_transactions",
  "virtual_orders",
  "virtual_positions",
  "virtual_trades",
  "user_notifications",
  "support_tickets",
  "leads",
  "league_registrations",
  "referrals",
  "system_meta",
  "ai_revisions",
  "insights",
  "risk_breaches",
  "risk_events",
  "journal_entries",
];
const LOCAL_SETTINGS_EXCLUDED = new Set(["email_config", "email_logs"]);

function saveLocalEmailSetting(id, doc) {
  if (id !== "email_config" && id !== "email_logs") return;
  const { emailPath } = getLocalStorePaths();
  const current = readJsonLocal(emailPath);
  if (current.__corrupt) return;
  current[id] = doc;
  writeJsonLocal(emailPath, current);
}
function hydrateLocalSnapshot(forceIfNewer = false) {
  if (localPersistenceDisabled()) return;
  const { authPath, authBackupPath, emailPath } = getLocalStorePaths();
  let diskMtime = 0;
  let emailMtime = 0;
  try {
    if (fs.existsSync(authPath)) {
      diskMtime = fs.statSync(authPath).mtimeMs;
    }
  } catch {
    diskMtime = 0;
  }
  try {
    if (fs.existsSync(emailPath)) {
      emailMtime = fs.statSync(emailPath).mtimeMs;
    }
  } catch {
    emailMtime = 0;
  }
  if (
    runtimeState.localHydrated &&
    runtimeState.hydratedStorePath === authPath
  ) {
    const authSame = diskMtime <= (runtimeState.lastHydratedMtimeMs || 0);
    const emailSame = emailMtime <= (runtimeState.lastEmailMtimeMs || 0);
    if (!forceIfNewer || (authSame && emailSame)) return;
  }
  runtimeState.localHydrated = true;
  runtimeState.hydratedStorePath = authPath;
  if (diskMtime > 0) runtimeState.lastHydratedMtimeMs = diskMtime;
  if (emailMtime > 0) runtimeState.lastEmailMtimeMs = emailMtime;

  const persistedEmail = readJsonLocal(emailPath);
  if (!MEMORY_COLLECTIONS.has("settings"))
    MEMORY_COLLECTIONS.set("settings", new Map());
  const settingsMap = MEMORY_COLLECTIONS.get("settings");
  if (!persistedEmail.__corrupt) {
    if (persistedEmail.email_config) {
      settingsMap.set("email_config", persistedEmail.email_config);
    }
    if (persistedEmail.email_logs) {
      settingsMap.set("email_logs", persistedEmail.email_logs);
    }
  }
  const persisted = readJsonLocal(authPath, authBackupPath);
  if (persisted.__corrupt) {
    runtimeState.localReadError = true;
    console.warn(
      "[store] Local store snapshot is unreadable; skipping overwrite to protect data.",
    );
    return;
  }
  runtimeState.localReadError = false;
  if (persisted.cert_template) {
    settingsMap.set("cert_template", persisted.cert_template);
  }
  if (Array.isArray(persisted.settings)) {
    for (const item of persisted.settings) {
      if (item && item.id && !LOCAL_SETTINGS_EXCLUDED.has(String(item.id))) {
        settingsMap.set(String(item.id), item);
      }
    }
  }
  for (const col of PERSISTED_LOCAL_COLLECTIONS) {
    if (Array.isArray(persisted[col])) {
      const m = new Map();
      for (const item of persisted[col]) {
        if (item && item.id) m.set(String(item.id), item);
      }
      MEMORY_COLLECTIONS.set(col, m);
    }
  }
}
function saveLocalSnapshot() {
  if (localPersistenceDisabled()) return;
  if (runtimeState.localReadError) return;
  const { authPath, authBackupPath } = getLocalStorePaths();
  const snapshot = {};
  for (const col of PERSISTED_LOCAL_COLLECTIONS) {
    const m = MEMORY_COLLECTIONS.get(col);
    if (m) snapshot[col] = [...m.values()];
  }
  const settingsMap = MEMORY_COLLECTIONS.get("settings");
  if (settingsMap) {
    const safeSettings = [];
    for (const [k, v] of settingsMap.entries()) {
      if (!LOCAL_SETTINGS_EXCLUDED.has(String(k))) safeSettings.push(v);
    }
    snapshot.settings = safeSettings;
    if (settingsMap.has("cert_template")) {
      snapshot.cert_template = settingsMap.get("cert_template");
    }
  }
  writeJsonLocal(authPath, snapshot, authBackupPath);
}
function memoryStore() {
  ensureMemorySeeded();
  hydrateLocalSnapshot(true);
  const mapOf = (col) => {
    if (!MEMORY_COLLECTIONS.has(col)) MEMORY_COLLECTIONS.set(col, new Map());
    return MEMORY_COLLECTIONS.get(col);
  };
  const all = async (col) => {
    hydrateLocalSnapshot(true);
    return [...mapOf(col).values()];
  };
  const get = async (col, id) => {
    hydrateLocalSnapshot(true);
    const hit = mapOf(col).get(String(id)) ?? null;
    if (hit) return hit;
    if (col === "media_assets") {
      const diskAsset = readLocalMediaAsset(id);
      if (diskAsset) {
        mapOf(col).set(String(id), diskAsset);
        return diskAsset;
      }
    }
    return null;
  };
  const put = async (col, doc) => {
    hydrateLocalSnapshot(true);
    const m = mapOf(col);
    m.set(String(doc.id), doc);
    if (col === "media_assets") {
      writeLocalMediaAsset(doc);
    }
    if (col === "settings") {
      saveLocalEmailSetting(String(doc.id), doc);
    }
    if (col === "settings" || PERSISTED_LOCAL_COLLECTIONS.includes(col)) {
      saveLocalSnapshot();
    }
    return doc;
  };
  const del = async (col, id) => {
    hydrateLocalSnapshot(true);
    const m = mapOf(col);
    m.delete(String(id));
    if (col === "media_assets") {
      deleteLocalMediaAsset(id);
    }
    if (col === "settings" || PERSISTED_LOCAL_COLLECTIONS.includes(col)) {
      saveLocalSnapshot();
    }
  };
  const delAll = async (col) => {
    hydrateLocalSnapshot(true);
    mapOf(col).clear();
    if (col === "settings" || PERSISTED_LOCAL_COLLECTIONS.includes(col)) {
      saveLocalSnapshot();
    }
  };
  const findOne = async (col, pred) => (await all(col)).find(pred) || null;
  const findByField = async (col, field, value) =>
    (await all(col)).filter((doc) => doc && doc[field] === value);
  return { all, get, put, del, delAll, findOne, findByField };
}

// ---------- document store ----------
const DB_CATALOG_COLLECTIONS = new Set([
  "settings",
  "plans",
  "blogs",
  "certificates",
  "weekly_payouts",
  "leaderboard",
  "stories",
  "coupons",
  "system_meta",
]);

function dbTtlFor(col) {
  if (col === "media_assets") return 300_000;
  return DB_CATALOG_COLLECTIONS.has(col) ? 120_000 : 20_000;
}

export function withDbReadCache(rawStore, namespace = "remote") {
  const cache = getDbCache();
  const allKey = (col) => `${namespace}:${col}`;
  const docKey = (col, id) => `${namespace}:${col}:${String(id)}`;
  const fieldKey = (col, field, val) =>
    `${namespace}:${col}:${String(field)}=${String(val)}`;

  const invalidateCol = (col, id = null) => {
    cache.all.delete(allKey(col));
    const fieldPrefix = `${namespace}:${col}:`;
    for (const k of cache.field.keys()) {
      if (k.startsWith(fieldPrefix)) cache.field.delete(k);
    }
    if (id !== null) {
      cache.doc.delete(docKey(col, id));
      return;
    }
    for (const k of cache.doc.keys()) {
      if (k.startsWith(fieldPrefix)) cache.doc.delete(k);
    }
  };

  const setBoundedDoc = (col, id, value, expiresAt) => {
    const k = docKey(col, id);
    if (col === "media_assets") {
      // Bound large base64 media docs in cache to avoid memory bloat
      let mediaCount = 0;
      let oldestMediaKey = null;
      const mediaPrefix = `${namespace}:media_assets:`;
      for (const existingKey of cache.doc.keys()) {
        if (existingKey.startsWith(mediaPrefix)) {
          if (oldestMediaKey === null) oldestMediaKey = existingKey;
          mediaCount++;
        }
      }
      if (mediaCount >= 24 && oldestMediaKey) {
        cache.doc.delete(oldestMediaKey);
      }
    }
    cache.doc.set(k, { value, expiresAt });
  };

  const all = async (col) => {
    const nowMs = Date.now();
    const k = allKey(col);
    const cached = cache.all.get(k);
    if (cached && cached.expiresAt > nowMs) {
      return cached.value;
    }
    const pending = cache.inFlightAll.get(k);
    if (pending) return pending;
    const task = (async () => {
      try {
        const list = await rawStore.all(col);
        const exp = Date.now() + dbTtlFor(col);
        cache.all.set(k, { value: list, expiresAt: exp });
        for (const item of list) {
          if (item && item.id) {
            setBoundedDoc(col, item.id, item, exp);
          }
        }
        return list;
      } finally {
        cache.inFlightAll.delete(k);
      }
    })();
    cache.inFlightAll.set(k, task);
    return task;
  };

  const get = async (col, id) => {
    const nowMs = Date.now();
    const dk = docKey(col, id);
    const cached = cache.doc.get(dk);
    if (cached && cached.expiresAt > nowMs) {
      return cached.value;
    }
    const colCached = cache.all.get(allKey(col));
    if (colCached && colCached.expiresAt > nowMs) {
      const hit =
        colCached.value.find((item) => String(item?.id) === String(id)) ?? null;
      setBoundedDoc(col, id, hit, colCached.expiresAt);
      return hit;
    }
    const pending = cache.inFlightDoc.get(dk);
    if (pending) return pending;
    const task = (async () => {
      try {
        const doc = await rawStore.get(col, id);
        setBoundedDoc(col, id, doc, Date.now() + dbTtlFor(col));
        return doc;
      } finally {
        cache.inFlightDoc.delete(dk);
      }
    })();
    cache.inFlightDoc.set(dk, task);
    return task;
  };

  const findByField = async (col, field, value) => {
    const nowMs = Date.now();
    const colCached = cache.all.get(allKey(col));
    if (colCached && colCached.expiresAt > nowMs) {
      return colCached.value.filter((doc) => doc && doc[field] === value);
    }
    const fk = fieldKey(col, field, value);
    const cached = cache.field.get(fk);
    if (cached && cached.expiresAt > nowMs) {
      return cached.value;
    }
    const pending = cache.inFlightField.get(fk);
    if (pending) return pending;
    const task = (async () => {
      try {
        const list =
          typeof rawStore.findByField === "function"
            ? await rawStore.findByField(col, field, value)
            : (await all(col)).filter((doc) => doc && doc[field] === value);
        cache.field.set(fk, {
          value: list,
          expiresAt: Date.now() + dbTtlFor(col),
        });
        return list;
      } finally {
        cache.inFlightField.delete(fk);
      }
    })();
    cache.inFlightField.set(fk, task);
    return task;
  };

  const put = async (col, doc) => {
    const saved = await rawStore.put(col, doc);
    invalidateCol(col);
    if (saved && saved.id) {
      setBoundedDoc(col, saved.id, saved, Date.now() + dbTtlFor(col));
    }
    return saved;
  };

  const del = async (col, id) => {
    await rawStore.del(col, id);
    invalidateCol(col, id);
  };

  const delAll = async (col) => {
    await rawStore.delAll(col);
    invalidateCol(col);
  };

  const findOne = async (col, pred) => (await all(col)).find(pred) || null;
  return { all, get, put, del, delAll, findOne, findByField };
}

function store(sb) {
  const all = async (col) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb
        .from("docs")
        .select("data")
        .eq("collection", col)
        .order("id", { ascending: true })
        .range(from, from + 999);
      if (error) throw error;
      const rows = Array.isArray(data) ? data : [];
      out.push(...rows.map((r) => r?.data).filter((d) => d != null));
      if (rows.length < 1000) break;
    }
    return out;
  };
  const get = async (col, id) => {
    const { data, error } = await sb
      .from("docs")
      .select("data")
      .eq("collection", col)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? data.data : null;
  };
  const findByField = async (col, field, value) => {
    try {
      const safeField = String(field || "").replace(/[^a-zA-Z0-9_]/g, "");
      if (!safeField)
        return (await all(col)).filter((d) => d && d[field] === value);
      const out = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await sb
          .from("docs")
          .select("data")
          .eq("collection", col)
          .eq(`data->>${safeField}`, String(value))
          .order("id", { ascending: true })
          .range(from, from + 999);
        if (error) throw error;
        out.push(...data.map((r) => r.data));
        if (data.length < 1000) break;
      }
      return out;
    } catch {
      return (await all(col)).filter((d) => d && d[field] === value);
    }
  };
  const put = async (col, doc) => {
    const { error } = await sb
      .from("docs")
      .upsert({ collection: col, id: String(doc.id), data: doc });
    if (error) throw error;
    return doc;
  };
  const del = async (col, id) => {
    const { error } = await sb
      .from("docs")
      .delete()
      .eq("collection", col)
      .eq("id", id);
    if (error) throw error;
  };
  const delAll = async (col) => {
    const { error } = await sb.from("docs").delete().eq("collection", col);
    if (error) throw error;
  };
  const findOne = async (col, pred) => (await all(col)).find(pred) || null;
  return { all, get, put, del, delAll, findOne, findByField };
}

async function getPgStore(pgUrl) {
  if (!runtimeState.pgSql || runtimeState.pgUrl !== pgUrl) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(pgUrl, { max: 5, idle_timeout: 20 });
    await sql`
      create table if not exists public.docs (
        collection text not null,
        id text not null,
        data jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        primary key (collection, id)
      )
    `;
    await sql`create index if not exists docs_collection_idx on public.docs (collection)`;
    runtimeState.pgSql = sql;
    runtimeState.pgUrl = pgUrl;
  }
  const sql = runtimeState.pgSql;
  const all = async (col) => {
    const rows =
      await sql`select data from public.docs where collection = ${col}`;
    return rows.map((r) =>
      typeof r.data === "string" ? JSON.parse(r.data) : r.data,
    );
  };
  const get = async (col, id) => {
    const rows =
      await sql`select data from public.docs where collection = ${col} and id = ${String(id)} limit 1`;
    if (!rows.length) return null;
    const raw = rows[0].data;
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  };
  const findByField = async (col, field, value) => {
    const safeField = String(field || "").replace(/[^a-zA-Z0-9_]/g, "");
    if (!safeField)
      return (await all(col)).filter((d) => d && d[field] === value);
    const rows =
      await sql`select data from public.docs where collection = ${col} and data ->> ${safeField} = ${String(value)}`;
    return rows.map((r) =>
      typeof r.data === "string" ? JSON.parse(r.data) : r.data,
    );
  };
  const put = async (col, doc) => {
    const docId = String(doc.id);
    await sql`
      insert into public.docs (collection, id, data)
      values (${col}, ${docId}, ${sql.json(doc)})
      on conflict (collection, id) do update set data = excluded.data
    `;
    return doc;
  };
  const del = async (col, id) => {
    await sql`delete from public.docs where collection = ${col} and id = ${String(id)}`;
  };
  const delAll = async (col) => {
    await sql`delete from public.docs where collection = ${col}`;
  };
  const findOne = async (col, pred) => (await all(col)).find(pred) || null;
  return { all, get, put, del, delAll, findOne, findByField };
}

const byDesc = (k) => (a, b) =>
  String(b[k] ?? "").localeCompare(String(a[k] ?? ""));
const byNum =
  (k, dir = 1) =>
  (a, b) =>
    dir * ((Number(a[k]) || 0) - (Number(b[k]) || 0));

function mergeSettings(base, override) {
  if (!override || typeof override !== "object" || Array.isArray(override))
    return override;
  const out = { ...base };
  for (const [k, v] of Object.entries(override)) {
    if (
      base &&
      typeof base[k] === "object" &&
      !Array.isArray(base[k]) &&
      v &&
      typeof v === "object" &&
      !Array.isArray(v)
    ) {
      out[k] = mergeSettings(base[k], v);
    } else out[k] = v;
  }
  return out;
}

// ---------- crypto ----------
async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    typeof message === "string" ? new TextEncoder().encode(message) : message,
  );
  return [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length)
    return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------- razorpay & UPI QR ----------
function razorpayCreds() {
  return getRazorpayCredentials(env);
}
function hasRazorpayKeys() {
  return hasValidRazorpayKeys(razorpayCreds());
}
function requireRazorpay() {
  const creds = razorpayCreds();
  if (!hasValidRazorpayKeys(creds)) fail(500, "Razorpay is not configured");
  return creds;
}
const QR_IMG_WIDTH = 300;
const RZP_CALL_TIMEOUT_MS = 4500;
const RZP_QR_DISABLED_TTL_MS = 10 * 60_000;
const upiQrDataUrlCache = new Map();
const rzpProxyPngCache = new Map();
const rzpQrDisabledCache = new Map();

function setBoundedMap(map, key, val, maxSize) {
  if (map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, val);
}

function withRazorpayTimeout(
  promise,
  ms = RZP_CALL_TIMEOUT_MS,
  label = "Razorpay request",
) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            Object.assign(new Error(`${label} timed out`), {
              statusCode: 504,
              code: "TIMEOUT",
            }),
          ),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

function isRzpQrFeatureDisabled(keyId) {
  if (process.env.VITEST || !keyId) return false;
  const expiresAt = rzpQrDisabledCache.get(keyId);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    rzpQrDisabledCache.delete(keyId);
    return false;
  }
  return true;
}

function markRzpQrFeatureDisabled(keyId, errText) {
  if (process.env.VITEST || !keyId) return;
  if (
    /qr code feature is not enabled|not enabled for your account|feature.*not.*enabled/i.test(
      String(errText || ""),
    )
  ) {
    setBoundedMap(
      rzpQrDisabledCache,
      keyId,
      Date.now() + RZP_QR_DISABLED_TTL_MS,
      16,
    );
  }
}

let _qrCodeModPromise = null;
async function getQrCode() {
  if (!_qrCodeModPromise) {
    _qrCodeModPromise = import("qrcode").then((m) => m.default || m);
  }
  return _qrCodeModPromise;
}

async function generateFastQrDataUrl(upiString) {
  const key = str(upiString);
  const cached = upiQrDataUrlCache.get(key);
  if (cached) return cached;
  const QRCode = await getQrCode();
  const dataUrl = await QRCode.toDataURL(key, {
    width: QR_IMG_WIDTH,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#0b0d10", light: "#ffffff" },
  });
  setBoundedMap(upiQrDataUrlCache, key, dataUrl, 48);
  return dataUrl;
}

async function buildUpiQrPayload({ upiId, brandName, amount, note }) {
  const cleanUpi = str(upiId).trim() || "indifunded@upi";
  const cleanBrand = str(brandName).trim() || "IndiFunded";
  const cleanAmount = Number(amount || 0).toFixed(2);
  const cleanNote = str(note || "IndiFunded")
    .replace(/[^\w\s-]/g, " ")
    .trim()
    .slice(0, 50);
  const upiLink = `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${encodeURIComponent(cleanBrand)}&am=${cleanAmount}&cu=INR&tn=${encodeURIComponent(cleanNote)}`;
  const qrImage = await generateFastQrDataUrl(upiLink);
  return { upiId: cleanUpi, upiLink, qrImage };
}

// ---------- validation helpers ----------
const str = (v) => (v == null ? "" : String(v));
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(v));
function requireEmail(v, field = "email") {
  if (!isEmail(v)) fail(422, `Invalid ${field}`);
  return str(v).trim().toLowerCase();
}
const num = (v, d = 0) =>
  v === null || v === undefined || v === "" || isNaN(Number(v)) ? d : Number(v);
const int = (v, d = 0) => Math.trunc(num(v, d));
const bool = (v, d = false) => (v === undefined || v === null ? d : !!v);
const strList = (v) => (Array.isArray(v) ? v.map(str) : []);

function planFields(b) {
  if (!str(b.name)) fail(422, "name is required");
  return {
    name: str(b.name),
    account_size: int(b.account_size),
    challenge_fee: num(b.challenge_fee),
    original_price:
      b.original_price === null ||
      b.original_price === undefined ||
      b.original_price === ""
        ? null
        : num(b.original_price),
    profit_target_points: int(b.profit_target_points, 750),
    profit_share: int(b.profit_share, 70),
    max_loss_limit: int(b.max_loss_limit, 20),
    min_trading_days: int(b.min_trading_days, 10),
    total_trading_days: int(b.total_trading_days, 15),
    trades_per_day: int(b.trades_per_day, 3),
    description: str(b.description),
    features: strList(b.features),
    popular: bool(b.popular),
    order: int(b.order),
  };
}
function blogFields(b) {
  if (!str(b.slug) || !str(b.title)) fail(422, "slug and title are required");
  return {
    slug: str(b.slug),
    title: str(b.title),
    excerpt: str(b.excerpt),
    content: str(b.content),
    cover_image: str(b.cover_image),
    author: str(b.author) || "IndiFunded Team",
    published: bool(b.published, true),
  };
}
function makeCertCode() {
  return `IF-CERT-${randomBytes(3).toString("hex").toUpperCase()}`;
}
function certFields(b, fallbackCode = "") {
  if (!str(b.image_url)) fail(422, "image_url is required");
  const code =
    str(b.certificate_code).trim().toUpperCase().slice(0, 64) ||
    fallbackCode ||
    makeCertCode();
  const last4 = utrLast4(b.utr_last4 || b.utr || "");
  return {
    image_url: str(b.image_url),
    trader_name: str(b.trader_name),
    amount: num(b.amount),
    plan: str(b.plan),
    account_size: int(b.account_size),
    payout_date: str(b.payout_date),
    certificate_code: code,
    payout_id: str(b.payout_id).trim().toUpperCase().slice(0, 64),
    verification_url: str(b.verification_url).trim().slice(0, 500),
    template_used: bool(b.template_used, false),
    ...(last4 ? { utr_last4: last4 } : {}),
    order: int(b.order),
    visible: bool(b.visible, true),
    ...(b.trader_email
      ? { trader_email: str(b.trader_email).toLowerCase() }
      : {}),
  };
}
function couponFields(b) {
  const dp = num(b.discount_percent);
  if (dp < 0 || dp > 90) fail(422, "discount_percent must be between 0 and 90");
  return {
    code: str(b.code).trim().toUpperCase(),
    discount_percent: dp,
    active: bool(b.active, true),
    max_uses:
      b.max_uses === null || b.max_uses === undefined || b.max_uses === ""
        ? null
        : int(b.max_uses),
    expires_at: b.expires_at ? str(b.expires_at) : null,
    description: str(b.description),
  };
}
function leaderboardFields(b) {
  if (!str(b.name)) fail(422, "name is required");
  return {
    name: str(b.name),
    plan: str(b.plan) || "Standard",
    total_payout: num(b.total_payout),
    city: str(b.city),
    avatar_url: str(b.avatar_url),
    verified: bool(b.verified, true),
    rank_note: str(b.rank_note),
  };
}

export function couponUsable(c) {
  if (!c || c.active === false) return false;
  if (
    c.max_uses !== null &&
    c.max_uses !== undefined &&
    (c.used_count || 0) >= c.max_uses
  )
    return false;
  if (c.expires_at) {
    const exp = new Date(c.expires_at);
    if (!isNaN(exp.getTime()) && exp < new Date()) return false;
  }
  return true;
}

// ---------- main ----------
const sendingWelcomeFor = new Set();
const recentWelcomeAttempt = new Map();

function sanitizeErrorText(raw) {
  return String(raw || "Unknown error")
    .replace(
      /(postgres(?:ql)?|redis|mongodb(?:\+srv)?):\/\/[^\s"']+/gi,
      "$1://[REDACTED]",
    )
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(
      /([?&](?:key|token|secret|password|apikey)=)[^&\s"']+/gi,
      "$1[REDACTED]",
    )
    .slice(0, 600);
}

function recordApiError(
  err,
  request,
  routePath,
  storageMode = runtimeState.lastStorageMode,
) {
  const id = `ERR-${randomBytes(4).toString("hex").toUpperCase()}`;
  const entry = {
    id,
    timestamp: now(),
    method: request?.method ? String(request.method).toUpperCase() : "GET",
    path: str(routePath || "/"),
    storage_mode: str(storageMode || "unknown"),
    error_name: str(err?.name || "Error"),
    message: sanitizeErrorText(
      err instanceof Error
        ? err.message
        : err && typeof err === "object" && typeof err.message === "string"
          ? err.message
          : (() => {
              try {
                return JSON.stringify(err);
              } catch {
                return String(err);
              }
            })(),
    ),
    code: err?.code ? str(err.code) : undefined,
  };
  if (!Array.isArray(runtimeState.recentApiErrors)) {
    runtimeState.recentApiErrors = [];
  }
  runtimeState.recentApiErrors.unshift(entry);
  if (runtimeState.recentApiErrors.length > 30) {
    runtimeState.recentApiErrors.length = 30;
  }
  console.error(
    "[api-error]",
    JSON.stringify(entry),
    err instanceof Error && err.stack ? err.stack : "",
  );
  return entry;
}

export async function handleApi(request, splat) {
  const cleanPath = "/" + (splat || "").replace(/^\/+|\/+$/g, "");
  try {
    return await route(request, cleanPath);
  } catch (e) {
    if (
      e instanceof HttpError ||
      (e &&
        (e.name === "HttpError" ||
          (typeof e.status === "number" && e.detail !== undefined)))
    ) {
      return json({ detail: e.detail, ...(e.extra || {}) }, e.status);
    }
    const logged = recordApiError(e, request, cleanPath);
    return json(
      {
        detail: "Internal server error",
        error_id: logged.id,
        path: logged.path,
        timestamp: logged.timestamp,
      },
      500,
    );
  }
}

async function probeSupabaseReachable(sb) {
  if (process.env["VITEST"]) return true;
  const nowMs = Date.now();
  const cached = runtimeState.supabaseProbe;
  if (cached) {
    const ttl = cached.ok ? 300_000 : 15_000;
    if (nowMs - cached.checkedAt < ttl) {
      return cached.ok;
    }
  }
  if (runtimeState.supabaseProbeInFlight) {
    return runtimeState.supabaseProbeInFlight;
  }
  const task = (async () => {
    try {
      const res = await Promise.race([
        sb.from("docs").select("id").limit(1),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("timeout")), 800),
        ),
      ]);
      const ok = !res?.error;
      const errorCode = ok ? "" : String(res?.error?.code || "");
      const errorMessage = ok
        ? ""
        : String(res?.error?.message || "probe failed");
      if (!ok) {
        console.warn(
          "[store] Supabase unavailable, falling back if allowed:",
          errorCode,
          errorMessage,
        );
      }
      runtimeState.supabaseProbe = {
        ok,
        checkedAt: Date.now(),
        errorCode,
        errorMessage,
      };
      return ok;
    } catch (err) {
      const errorMessage = String(err?.message || err || "unreachable");
      console.warn(
        "[store] Supabase unreachable, falling back if allowed:",
        errorMessage,
      );
      runtimeState.supabaseProbe = {
        ok: false,
        checkedAt: Date.now(),
        errorCode: "",
        errorMessage,
      };
      return false;
    } finally {
      runtimeState.supabaseProbeInFlight = null;
    }
  })();
  runtimeState.supabaseProbeInFlight = task;
  return task;
}

async function route(request, path) {
  const configProblem = supabaseConfigProblem();
  const hasServiceRole = configProblem === null;
  const pgUrl = env("DATABASE_URL") || env("LOVABLE_DB_MIGRATION_URL");
  if (configProblem && configProblem !== "not_configured") {
    console.error(`[Supabase] Configuration problem: ${configProblem}`);
  }
  const sbAuth = hasServiceRole
    ? (await import("@/integrations/supabase/client.server")).supabaseAdmin
    : null;
  let sb = sbAuth;
  if (sb && !(await probeSupabaseReachable(sb))) {
    sb = null;
  }
  let db;
  let storageMode;
  if (sb) {
    db = withDbReadCache(store(sb), "sb");
    storageMode = "supabase";
  } else if (pgUrl && !process.env["VITEST"]) {
    try {
      db = withDbReadCache(await getPgStore(pgUrl), "pg");
      storageMode = "postgres";
    } catch (pgErr) {
      if (!allowMemoryStore()) {
        console.error("[store] Postgres unavailable:", pgErr?.message || pgErr);
        db = unavailableStore("Postgres connection failed");
        storageMode = "unavailable";
      } else {
        console.warn(
          "[store] Postgres unavailable, falling back to local snapshot:",
          pgErr?.message || pgErr,
        );
        db = memoryStore();
        storageMode = "memory";
      }
    }
  } else if (!allowMemoryStore()) {
    const probe = runtimeState.supabaseProbe;
    const unavailableReason =
      hasServiceRole && probe && !probe.ok
        ? probe.errorCode === "PGRST205" ||
          probe.errorCode === "42P01" ||
          /could not find the table|does not exist/i.test(
            probe.errorMessage || "",
          )
          ? "Supabase schema missing (public.docs not found) — run supabase/migrations/20261123000000_indifunded_core_schema.sql"
          : probe.errorMessage || "Supabase database unreachable"
        : configProblem && configProblem !== "not_configured"
          ? configProblem
          : "SUPABASE_URL and SUPABASE_SECRET_KEY are not set";
    db = unavailableStore(unavailableReason);
    storageMode = "unavailable";
  } else {
    db = memoryStore();
    storageMode = "memory";
    if (isNetlifyRuntime()) {
      const { persistentContentStore } = await import("./content-store");
      db = withDbReadCache(persistentContentStore(db), "netlify");
    }
  }
  runtimeState.lastStorageMode = storageMode;
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const seg = path.split("/").filter(Boolean);
  const is = (m, pattern) => {
    if (m !== method) return null;
    const p = pattern.split("/").filter(Boolean);
    if (p.length !== seg.length) return null;
    const params = {};
    for (let i = 0; i < p.length; i++) {
      if (p[i].startsWith(":"))
        params[p[i].slice(1)] = decodeURIComponent(seg[i]);
      else if (p[i] !== seg[i]) return null;
    }
    return params;
  };
  let rawBody = null;
  const body = async () => {
    if (rawBody === null) rawBody = await request.text();
    if (!rawBody) return {};
    try {
      return JSON.parse(rawBody);
    } catch {
      fail(400, "Invalid JSON");
    }
  };

  const isRealOverride = (v) => Boolean(v && !/^MY_/i.test(v) && v !== '""');
  const adminEmail = () => {
    const o = env("ADMIN_EMAIL").trim().toLowerCase();
    return isRealOverride(o) ? o : "owner@indifunded.com";
  };
  const isAdminIdentifier = (identifier) => {
    const clean = String(identifier || "")
      .trim()
      .toLowerCase();
    return (
      clean === "admin" ||
      clean === "admin@indifunded.com" ||
      clean === adminEmail()
    );
  };
  const normalizeAdminEmail = (identifier) => {
    const clean = String(identifier || "")
      .trim()
      .toLowerCase();
    return clean === "admin" ? "admin@indifunded.com" : clean;
  };
  const adminSecret = () => {
    const explicit = env("ADMIN_SESSION_SECRET");
    if (explicit) return explicit;
    const secretKey = supabaseSecretKey();
    if (secretKey) return secretKey;
    // The built-in fallback below is derived from public source code, so it must never
    // be used on a real deployment: anyone could forge a login token with it.
    if (isProductionRuntime())
      fail(500, "Server security configuration is incomplete");
    return createHmac("sha256", "indifunded-admin-secret")
      .update(ADMIN_HASH + (env("SUPABASE_URL") || "local"))
      .digest("hex");
  };
  const verifyScryptHash = (pw, hashStr) => {
    const [salt, hex] = String(hashStr || "").split(":");
    if (!salt || !hex) return false;
    const derived = scryptSync(pw, salt, 64);
    const expected = Buffer.from(hex, "hex");
    return (
      derived.length === expected.length && timingSafeEqual(derived, expected)
    );
  };
  const verifyAdminPassword = (candidate) => {
    const pw = String(candidate || "");
    const override = env("ADMIN_PASSWORD");
    if (isRealOverride(override)) {
      const a = Buffer.from(pw, "utf8");
      const b = Buffer.from(override, "utf8");
      if (a.length === b.length && timingSafeEqual(a, b)) return true;
    }
    return (
      verifyScryptHash(pw, ADMIN_USER_HASH) || verifyScryptHash(pw, ADMIN_HASH)
    );
  };
  const verifyAdminPasswordAsync = async (candidate) => {
    const pw = String(candidate || "");
    if (!pw) return false;
    try {
      const customCred = await db.get("local_credentials", "admin-indifunded");
      if (customCred?.password_hash) {
        return verifyScryptHash(pw, customCred.password_hash);
      }
    } catch {
      // fall through to env/default hash check if credential lookup fails transiently
    }
    return verifyAdminPassword(pw);
  };
  const signAdminToken = (email) => {
    const payload = Buffer.from(
      JSON.stringify({
        sub: "admin-indifunded",
        email,
        role: "admin",
        exp: Date.now() + 7 * 24 * 3600 * 1000,
      }),
    ).toString("base64url");
    const sig = createHmac("sha256", adminSecret())
      .update(payload)
      .digest("base64url");
    return `ifa.${payload}.${sig}`;
  };
  const verifyAdminToken = (token) => {
    if (!token || !token.startsWith("ifa.")) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [, payload, sig] = parts;
    const expectedSig = createHmac("sha256", adminSecret())
      .update(payload)
      .digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const data = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8"),
      );
      if (!data || data.role !== "admin" || !data.exp || data.exp < Date.now())
        return null;
      return {
        id: data.sub || "admin-indifunded",
        email: str(data.email) || adminEmail(),
        name: "IndiFunded Admin",
        phone: "",
        role: "admin",
        created_at: "2026-01-01T00:00:00+00:00",
      };
    } catch {
      return null;
    }
  };

  const hashLocalPassword = (pw) => {
    const salt = randomBytes(16).toString("hex");
    const derived = scryptSync(String(pw || ""), salt, 64).toString("hex");
    return `${salt}:${derived}`;
  };
  const verifyLocalPassword = (pw, storedHash) => {
    const [salt, hex] = String(storedHash || "").split(":");
    if (!salt || !hex) return false;
    const derived = scryptSync(String(pw || ""), salt, 64);
    const expected = Buffer.from(hex, "hex");
    return (
      derived.length === expected.length && timingSafeEqual(derived, expected)
    );
  };
  const signTraderToken = (user) => {
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.id,
        email: user.email,
        role: "user",
        exp: Date.now() + 7 * 24 * 3600 * 1000,
      }),
    ).toString("base64url");
    const sig = createHmac("sha256", adminSecret())
      .update(payload)
      .digest("base64url");
    return `ift.${payload}.${sig}`;
  };
  const verifyTraderToken = (token) => {
    if (!token || !token.startsWith("ift.")) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [, payload, sig] = parts;
    const expectedSig = createHmac("sha256", adminSecret())
      .update(payload)
      .digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const data = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8"),
      );
      if (!data || !data.sub || !data.exp || data.exp < Date.now()) return null;
      return data;
    } catch {
      return null;
    }
  };
  const signResetToken = (user, ver = "") => {
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.id,
        email: str(user.email).toLowerCase(),
        purpose: "password_reset",
        ver: String(ver || ""),
        exp: Date.now() + 30 * 60 * 1000,
      }),
    ).toString("base64url");
    const sig = createHmac("sha256", adminSecret())
      .update(payload)
      .digest("base64url");
    return `ifr.${payload}.${sig}`;
  };
  const verifyResetToken = (token) => {
    if (!token || !token.startsWith("ifr.")) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [, payload, sig] = parts;
    const expectedSig = createHmac("sha256", adminSecret())
      .update(payload)
      .digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    try {
      const data = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8"),
      );
      if (
        !data ||
        !data.sub ||
        data.purpose !== "password_reset" ||
        !data.exp ||
        data.exp < Date.now()
      ) {
        return null;
      }
      return data;
    } catch {
      return null;
    }
  };

  const sanitizeUserForClient = (u) => {
    if (!u || typeof u !== "object") return u;
    const { login_password: _lp, password_hash: _ph, ...safe } = u;
    return safe;
  };

  const supabaseEnvOverrides = () => ({
    SUPABASE_URL: env("SUPABASE_URL") || undefined,
    VITE_SUPABASE_URL: env("VITE_SUPABASE_URL") || undefined,
    SUPABASE_PUBLISHABLE_KEY: env("SUPABASE_PUBLISHABLE_KEY") || undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY:
      env("VITE_SUPABASE_PUBLISHABLE_KEY") || undefined,
    SUPABASE_SECRET_KEY: env("SUPABASE_SECRET_KEY") || undefined,
    SUPABASE_SERVICE_ROLE_KEY: env("SUPABASE_SERVICE_ROLE_KEY") || undefined,
    SUPABASE_JWKS_URL: env("SUPABASE_JWKS_URL") || undefined,
    SUPABASE_JWKS: env("SUPABASE_JWKS") || undefined,
    SUPABASE_PUBLIC_URL: env("SUPABASE_PUBLIC_URL") || undefined,
  });

  // ----- auth helpers -----
  let cachedUser;
  const currentUser = async () => {
    if (cachedUser !== undefined) return cachedUser;
    const h = request.headers.get("authorization") || "";
    const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
    if (!token) fail(401, "Not authenticated");
    if (token.startsWith("ifa.")) {
      const adminUser = verifyAdminToken(token);
      if (!adminUser) fail(401, "Invalid or expired admin session");
      cachedUser = adminUser;
      return cachedUser;
    }
    if (token.startsWith("ift.")) {
      const traderData = verifyTraderToken(token);
      if (!traderData) fail(401, "Invalid or expired session");
      const profile = await db.get("users", traderData.sub);
      if (!profile) fail(401, "Session expired — please sign in again");
      cachedUser = { ...profile, role: "user" };
      return cachedUser;
    }
    const tokenKey = createHash("sha256").update(token).digest("hex");
    if (!runtimeState.authTokenCache) runtimeState.authTokenCache = new Map();
    const cachedAuth = runtimeState.authTokenCache.get(tokenKey);
    let au = null;
    let role = "user";
    if (cachedAuth && cachedAuth.expiresAt > Date.now()) {
      au = cachedAuth.au;
      role = cachedAuth.role;
    } else {
      const { verifySupabaseUserJwt } = await import("./supabase-server");
      const verified = await verifySupabaseUserJwt(
        token,
        supabaseEnvOverrides(),
      );
      if (verified?.user?.id) {
        au = verified.user;
      } else if (sbAuth) {
        try {
          const { data, error } = await sbAuth.auth.getUser(token);
          if (!error && data?.user) au = data.user;
        } catch {
          // ignore transient Supabase Auth API lookup failure and treat as unauthenticated
        }
      }
      if (!au) {
        fail(
          401,
          verified?.error && /expired/i.test(verified.error)
            ? "Session expired — please sign in again"
            : "Invalid or expired session",
        );
      }
      if (sb) {
        try {
          const { data: roles } = await sb
            .from("user_roles")
            .select("role")
            .eq("user_id", au.id);
          if (Array.isArray(roles) && roles.some((r) => r?.role === "admin")) {
            role = "admin";
          }
        } catch {
          // ignore transient role lookup errors and keep default role
        }
      }
      if (runtimeState.authTokenCache.size >= 250) {
        const firstKey = runtimeState.authTokenCache.keys().next().value;
        if (firstKey !== undefined)
          runtimeState.authTokenCache.delete(firstKey);
      }
      runtimeState.authTokenCache.set(tokenKey, {
        au,
        role,
        expiresAt: Date.now() + 45_000,
      });
    }
    let profile = await db.get("users", au.id);
    if (!profile) {
      const name = str(au.user_metadata?.name) || str(au.email).split("@")[0];
      const first = (name.split(" ")[0] || "TRADER").toUpperCase();
      profile = {
        id: au.id,
        email: str(au.email).toLowerCase(),
        name,
        phone: str(au.user_metadata?.phone),
        apk_username: str(au.email).toLowerCase(),
        apk_password: `${first}@1234`,
        kyc: {},
        created_at: au.created_at || now(),
      };
      await db.put("users", profile);
    }
    cachedUser = { ...profile, role };
    return cachedUser;
  };
  const currentAdmin = async () => {
    const u = await currentUser();
    if (u.role !== "admin") fail(403, "Admin access required");
    return u;
  };
  const getAdminGoogleAccessSettings = async () => {
    let saved = null;
    try {
      saved = await db.get("settings", "admin_access");
    } catch {
      saved = null;
    }
    const envExtras = env("ADMIN_GOOGLE_EMAILS")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const savedEmails = Array.isArray(saved?.allowed_emails)
      ? saved.allowed_emails
          .map((s) => str(s).trim().toLowerCase())
          .filter(Boolean)
      : [];
    const allowed_emails = [...new Set([...envExtras, ...savedEmails])];
    const allow_any_google_admin =
      Boolean(saved?.allow_any_google_admin) ||
      env("ALLOW_ANY_GOOGLE_ADMIN") === "true";
    return {
      id: "admin_access",
      allowed_emails,
      allow_any_google_admin,
      updated_at: saved?.updated_at || null,
      updated_by: saved?.updated_by || null,
    };
  };

  let p;

  // ===== Same-origin Supabase Proxy (avoids browser extension/DNS blocks & Failed to fetch) =====
  if (path.startsWith("/supabase/")) {
    const subPath = path.slice("/supabase".length);
    const allowedPrefix =
      subPath.startsWith("/auth/v1/") ||
      subPath.startsWith("/rest/v1/") ||
      subPath.startsWith("/storage/v1/") ||
      subPath.startsWith("/functions/v1/");
    if (!allowedPrefix) fail(404, "Not found");
    const targetBase = env("SUPABASE_URL").replace(/\/+$/, "");
    const pubKey = env("SUPABASE_PUBLISHABLE_KEY");
    if (!targetBase || !pubKey) fail(503, "Supabase is not configured");
    const targetUrl = `${targetBase}${subPath}${url.search}`;
    const fwdHeaders = new Headers();
    for (const hName of [
      "accept",
      "apikey",
      "authorization",
      "content-type",
      "prefer",
      "range",
      "x-client-info",
      "x-supabase-api-version",
    ]) {
      const val = request.headers.get(hName);
      if (val) fwdHeaders.set(hName, val);
    }
    if (!fwdHeaders.has("apikey")) fwdHeaders.set("apikey", pubKey);
    const reqBody =
      method === "GET" || method === "HEAD" ? undefined : await request.text();
    try {
      const upstream = await fetch(targetUrl, {
        method,
        headers: fwdHeaders,
        body: reqBody,
        signal: AbortSignal.timeout(10000),
      });
      const resHeaders = new Headers();
      for (const hName of [
        "content-type",
        "x-supabase-api-version",
        "content-range",
        "sb-request-id",
      ]) {
        const val = upstream.headers.get(hName);
        if (val) resHeaders.set(hName, val);
      }
      const resBody = await upstream.arrayBuffer();
      return new Response(resBody, {
        status: upstream.status,
        headers: resHeaders,
      });
    } catch {
      return json(
        {
          error: "upstream_unreachable",
          message: "Auth service temporarily unavailable",
        },
        502,
      );
    }
  }

  // ===== Root & Health =====
  if (is("GET", "/")) return json({ message: "IndiFunded API" });
  if (is("GET", "/health")) {
    return json({
      ok: true,
      status: "healthy",
      timestamp: now(),
      sync_version: runtimeState.syncVersion,
    });
  }

  // Database connectivity check (safe to open in a browser: /api/health/db).
  // Reports only ok/not-ok and a generic hint; details go to the server log, never secrets.
  if (is("GET", "/health/db")) {
    const out = { ok: false, storage: storageMode, checked_at: now() };
    if (configProblem && configProblem !== "not_configured")
      out.config_problem = configProblem;
    try {
      if (storageMode === "supabase") {
        for (const table of ["docs", "user_roles"]) {
          const { error } = await sb.from(table).select("*").limit(1);
          if (error) throw error;
        }
        out.ok = true;
        out.tables = { docs: true, user_roles: true };
      } else if (storageMode === "postgres") {
        await db.all("system_meta");
        out.ok = true;
      } else if (storageMode === "memory") {
        out.error =
          "Running on temporary in-memory storage; data is NOT saved.";
      } else {
        out.error = "Database is not configured.";
      }
      if (
        !out.ok &&
        hasServiceRole &&
        runtimeState.supabaseProbe &&
        !runtimeState.supabaseProbe.ok
      ) {
        const pCode = String(runtimeState.supabaseProbe.errorCode || "");
        const pMsg = String(runtimeState.supabaseProbe.errorMessage || "");
        if (
          pCode === "42P01" ||
          pCode === "PGRST205" ||
          /could not find the table|does not exist/i.test(pMsg)
        ) {
          out.hint =
            "schema_missing: run the Supabase migration in supabase/migrations/";
        } else if (
          /invalid api key|jwt|unauthori[sz]ed|permission denied/i.test(pMsg) ||
          pCode === "42501"
        ) {
          out.hint =
            "key_rejected: check SUPABASE_SECRET_KEY and table permissions";
        } else if (
          /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|timeout/i.test(pMsg)
        ) {
          out.hint = "unreachable: check SUPABASE_URL";
        }
      }
    } catch (e) {
      const code = String(e?.code || "");
      const msg = String(e?.message || e || "");
      console.error("[health/db] check failed:", code, msg);
      out.error = "Database check failed.";
      if (
        code === "42P01" ||
        code === "PGRST205" ||
        /could not find the table|does not exist/i.test(msg)
      )
        out.hint =
          "schema_missing: run the Supabase migration in supabase/migrations/";
      else if (
        /invalid api key|jwt|unauthori[sz]ed|permission denied/i.test(msg) ||
        code === "42501"
      )
        out.hint =
          "key_rejected: check SUPABASE_SECRET_KEY and table permissions";
      else if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT/i.test(msg))
        out.hint = "unreachable: check SUPABASE_URL";
    }
    return json(out, out.ok ? 200 : 503);
  }

  // ===== Live Indian Market Data (Official Zerodha Kite Connect) =====
  const resolvePublicOrigin = () => {
    const isLocalHost = (host) =>
      /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(String(host || ""));
    const fwdHost = String(request.headers.get("x-forwarded-host") || "")
      .split(",")[0]
      .trim();
    const fwdProto = String(request.headers.get("x-forwarded-proto") || "")
      .split(",")[0]
      .trim()
      .toLowerCase();
    if (fwdHost && /^[A-Za-z0-9.-]+(:\d+)?$/.test(fwdHost)) {
      const proto = isLocalHost(fwdHost)
        ? fwdProto === "https"
          ? "https"
          : "http"
        : "https";
      return `${proto}://${fwdHost}`;
    }
    const envOrigin = String(env("APP_URL") || env("RENDER_EXTERNAL_URL") || "")
      .trim()
      .replace(/\/+$/, "");
    if (/^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/i.test(envOrigin)) {
      const u = new URL(envOrigin);
      const proto = isLocalHost(u.host) ? u.protocol : "https:";
      return `${proto}//${u.host}`;
    }
    if (!isLocalHost(url.host)) {
      return `https://${url.host}`;
    }
    return url.origin;
  };
  const hydrateKiteEnvAndSession = async () => {
    const kiteMod = await import("./kite-feed");
    kiteMod.setKiteEnvFallbacks({
      apiKey: env("KITE_API_KEY"),
      apiSecret: env("KITE_API_SECRET"),
      accessToken: env("KITE_ACCESS_TOKEN"),
    });
    if (!kiteMod.getKiteFeedStatus().hasAccessToken) {
      const saved = await db
        .get("local_credentials", "kite-session")
        .catch(() => null);
      if (saved?.access_token) {
        kiteMod.restoreKiteRuntimeSession(saved.access_token, {
          userName: saved.user_name || null,
          userId: saved.user_id || null,
          loginTime: saved.login_time || null,
        });
      }
    }
    return kiteMod;
  };
  if (is("GET", "/kite/status")) {
    const { getKiteFeedStatus, getKiteLoginUrl } =
      await hydrateKiteEnvAndSession();
    const { getIndianMarketStatus } = await import("./market-data");
    const status = getKiteFeedStatus();
    const origin = resolvePublicOrigin();
    return json(
      {
        ...status,
        loginUrlAvailable: Boolean(getKiteLoginUrl()),
        redirectCallbackUrl: `${origin}/api/kite/callback`,
        marketStatus: getIndianMarketStatus(),
      },
      200,
      { "cache-control": "no-store" },
    );
  }
  if (is("GET", "/kite/login-url")) {
    await currentAdmin();
    const { getKiteLoginUrl } = await hydrateKiteEnvAndSession();
    const loginUrl = getKiteLoginUrl();
    if (!loginUrl) {
      fail(400, "KITE_API_KEY is not configured in server secrets.");
    }
    const origin = resolvePublicOrigin();
    return json(
      { loginUrl, redirectCallbackUrl: `${origin}/api/kite/callback` },
      200,
      { "cache-control": "no-store" },
    );
  }
  if (is("POST", "/kite/session")) {
    await currentAdmin();
    const b = await body();
    const rawInput =
      str(b?.request_token) || str(b?.redirect_url) || str(b?.url);
    const { exchangeKiteRequestToken, getKiteFeedStatus } =
      await hydrateKiteEnvAndSession();
    const result = await exchangeKiteRequestToken(rawInput);
    if (!result.ok) {
      return json(
        { ok: false, detail: result.error || "Kite session exchange failed." },
        400,
        { "cache-control": "no-store" },
      );
    }
    if (result.accessToken) {
      await db.put("local_credentials", {
        id: "kite-session",
        access_token: result.accessToken,
        user_name: result.userName || null,
        user_id: result.userId || null,
        login_time: result.loginTime || now(),
        updated_at: now(),
      });
    }
    return json({ ok: true, status: getKiteFeedStatus() }, 200, {
      "cache-control": "no-store",
    });
  }
  if (is("POST", "/kite/logout")) {
    await currentAdmin();
    const { clearRuntimeKiteAccessToken, getKiteFeedStatus } =
      await hydrateKiteEnvAndSession();
    clearRuntimeKiteAccessToken();
    await db.del("local_credentials", "kite-session").catch(() => null);
    return json({ ok: true, status: getKiteFeedStatus() }, 200, {
      "cache-control": "no-store",
    });
  }
  if (is("GET", "/kite/callback")) {
    // Non-mutating redirect only: never exchange tokens on GET requests.
    const { extractKiteRequestToken } = await import("./kite-feed");
    const token = extractKiteRequestToken(
      url.searchParams.get("request_token") || "",
    );
    const dest = new URL("/admin/settings", resolvePublicOrigin());
    dest.searchParams.set("tab", "widgets");
    if (token) {
      dest.searchParams.set("kite_request_token", token);
    } else {
      dest.searchParams.set("kite_error", "missing_token");
    }
    return new Response(null, {
      status: 302,
      headers: {
        Location: dest.toString(),
        "cache-control": "no-store",
      },
    });
  }
  if (is("GET", "/market/quotes")) {
    await hydrateKiteEnvAndSession();
    const { getQuotes } = await import("./market-data");
    const raw = url.searchParams.get("symbols");
    const symbols = raw
      ? raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 120)
      : undefined;
    return json(await getQuotes(symbols), 200, {
      "cache-control": "no-store, no-cache, must-revalidate",
      pragma: "no-cache",
    });
  }
  if (is("GET", "/market/catalog")) {
    const { MARKET_INSTRUMENTS } = await import("./market-data");
    return json(MARKET_INSTRUMENTS);
  }
  if (is("GET", "/market/status")) {
    const [{ getKiteFeedStatus }, { getIndianMarketStatus }] =
      await Promise.all([hydrateKiteEnvAndSession(), import("./market-data")]);
    const kiteStatus = getKiteFeedStatus();
    return json(
      {
        ...kiteStatus,
        provider: kiteStatus.authHealthy ? "Kite" : null,
        connected: Boolean(kiteStatus.connected),
        kite: kiteStatus,
        marketStatus: getIndianMarketStatus(),
      },
      200,
      { "cache-control": "no-store" },
    );
  }
  if (is("GET", "/market/stream")) {
    const [
      { getQuotes, getIndianMarketStatus, resolveInstrument },
      {
        ensureKiteTicker,
        getKiteFeedStatus,
        resolveKiteInstrument,
        subscribeKiteTicks,
      },
    ] = await Promise.all([
      import("./market-data"),
      hydrateKiteEnvAndSession(),
    ]);
    const raw = url.searchParams.get("symbols") || "NIFTY,BANKNIFTY,SENSEX";
    const requestedSymbols = Array.from(
      new Set(
        raw
          .split(",")
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-Z0-9.&_-]{1,24}$/.test(s)),
      ),
    ).slice(0, 25);
    const wantedSet = new Set(requestedSymbols);
    const encoder = new TextEncoder();
    let cleanup = () => {};

    const getActiveProvider = () =>
      getKiteFeedStatus().authHealthy ? "Kite" : null;

    const stream = new ReadableStream({
      start(controller) {
        let closed = false;
        let lastFlush = 0;
        let pendingTimer = null;
        const pendingTicks = new Map();

        const sendEvent = (event, data) => {
          if (closed) return;
          try {
            controller.enqueue(
              encoder.encode(
                `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
              ),
            );
          } catch {
            cleanup();
          }
        };

        // Immediately flush stream headers for proxies/dev servers
        try {
          controller.enqueue(encoder.encode(": connected\n\n"));
        } catch {
          /* ignore */
        }

        const flushTicks = () => {
          pendingTimer = null;
          if (closed || pendingTicks.size === 0) return;
          lastFlush = Date.now();
          const list = Array.from(pendingTicks.values());
          pendingTicks.clear();
          sendEvent("quotes", {
            quotes: list,
            marketStatus: getIndianMarketStatus(),
            provider: getActiveProvider(),
            fetchedAt: new Date().toISOString(),
          });
        };

        const enqueueTick = (tick, source) => {
          if (closed || !wantedSet.has(tick.symbol)) return;
          const inst = resolveInstrument(tick.symbol);
          pendingTicks.set(tick.symbol, {
            symbol: inst.symbol,
            providerSymbol: inst.providerSymbol,
            name: inst.name,
            exchange: inst.exchange,
            kind: inst.kind,
            lot: inst.lot,
            ltp: tick.ltp,
            prevClose: tick.prevClose,
            open: tick.open,
            high: tick.high,
            low: tick.low,
            change: tick.change,
            changePct: tick.changePct,
            volume: tick.volume,
            source,
            marketStatus: getIndianMarketStatus(),
            updatedAt: new Date(tick.ts).toISOString(),
          });
          const elapsed = Date.now() - lastFlush;
          if (elapsed >= 120) {
            flushTicks();
          } else if (!pendingTimer) {
            pendingTimer = setTimeout(flushTicks, 120 - elapsed);
          }
        };

        const unsubscribeKite = subscribeKiteTicks((tick) =>
          enqueueTick(tick, "Kite"),
        );

        // Ensure live KiteTicker WS subscriptions when Kite is configured
        const kiteTokens = requestedSymbols
          .map((s) => resolveKiteInstrument(resolveInstrument(s))?.token)
          .filter((t) => Number.isInteger(t) && t > 0);
        if (kiteTokens.length) {
          void ensureKiteTicker(kiteTokens);
        }

        const pushSnapshot = () => {
          if (closed) return;
          getQuotes(requestedSymbols)
            .then((res) => {
              if (!closed && res?.quotes?.length) {
                sendEvent("quotes", {
                  ...res,
                  provider: getActiveProvider(),
                });
              }
            })
            .catch(() => {});
        };
        pushSnapshot();

        const snapMs = getIndianMarketStatus() === "LIVE" ? 1500 : 15000;
        const intervalId = setInterval(() => {
          const wsLive = getKiteFeedStatus().connected;
          if (!wsLive) {
            pushSnapshot();
          } else {
            sendEvent("ping", { ts: Date.now() });
          }
        }, snapMs);
        intervalId.unref?.();

        cleanup = () => {
          if (closed) return;
          closed = true;
          clearInterval(intervalId);
          if (pendingTimer) clearTimeout(pendingTimer);
          unsubscribeKite();
        };

        request.signal?.addEventListener?.(
          "abort",
          () => {
            cleanup();
            try {
              controller.close();
            } catch {
              /* already closed */
            }
          },
          { once: true },
        );
      },
      cancel() {
        cleanup();
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-store, must-revalidate",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      },
    });
  }
  // ===== Live Sync Endpoints (Admin -> Website real-time propagation) =====
  if (is("GET", "/sync/version")) {
    return json({
      version: runtimeState.syncVersion,
      updated_at: runtimeState.syncUpdatedAt,
    });
  }
  if (is("GET", "/sync/stream")) {
    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream({
      start(controller) {
        let closed = false;
        const send = (chunk) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            cleanup();
          }
        };
        const onSync = (payload) => {
          send(`event: sync\ndata: ${payload}\n\n`);
        };
        syncSubscribers.add(onSync);
        send(
          `event: sync\ndata: ${JSON.stringify({ version: runtimeState.syncVersion, scope: "init", updated_at: runtimeState.syncUpdatedAt })}\n\n`,
        );
        const pingId = setInterval(() => {
          send(`: ping ${Date.now()}\n\n`);
        }, 25000);
        pingId.unref?.();
        cleanup = () => {
          if (closed) return;
          closed = true;
          clearInterval(pingId);
          syncSubscribers.delete(onSync);
        };
        request.signal?.addEventListener?.(
          "abort",
          () => {
            cleanup();
            try {
              controller.close();
            } catch {
              /* already closed */
            }
          },
          { once: true },
        );
      },
      cancel() {
        cleanup();
      },
    });
    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-store, must-revalidate",
        connection: "keep-alive",
      },
    });
  }

  if (is("GET", "/market/candles")) {
    const { getCandles } = await import("./market-data");
    const sym = url.searchParams.get("symbol") || "NIFTY";
    const tf = url.searchParams.get("tf") || "5m";
    return json(await getCandles(sym, tf), 200, {
      "cache-control": "no-store, no-cache, must-revalidate",
      pragma: "no-cache",
    });
  }
  if (is("GET", "/market/search")) {
    const { searchSymbols } = await import("./market-data");
    const q = url.searchParams.get("q") || "";
    return json(await searchSymbols(q));
  }

  const appendEmailLog = async (entry) => {
    try {
      const existing = (await db.get("settings", "email_logs")) || {
        id: "email_logs",
        items: [],
      };
      const prev = Array.isArray(existing.items) ? existing.items : [];
      const nextItem = {
        id: uuid(),
        trigger: str(entry.trigger) || "signup",
        from: str(entry.from),
        to: str(entry.to),
        subject: str(entry.subject),
        provider: str(entry.provider) || "indifunded_default",
        status:
          entry.status === "sent"
            ? "sent"
            : entry.status === "queued"
              ? "queued"
              : "failed",
        message_id: str(entry.message_id),
        accepted: Array.isArray(entry.accepted) ? entry.accepted : [],
        error: str(entry.error),
        created_at: now(),
      };
      await db.put("settings", {
        id: "email_logs",
        items: [nextItem, ...prev].slice(0, 30),
        updated_at: now(),
      });
    } catch {
      // Never block auth flows on email log persistence.
    }
  };

  const triggerWelcomeEmailOnce = async (
    userProfile,
    { force = false } = {},
  ) => {
    if (!userProfile || userProfile.role === "admin") return null;
    if (!force && userProfile.welcome_sent_at) return null;
    const key = String(userProfile.id || "");
    if (!key || sendingWelcomeFor.has(key)) return null;
    const lastTry = recentWelcomeAttempt.get(key) || 0;
    if (!force && lastTry && Date.now() - lastTry < 10_000) return null;
    sendingWelcomeFor.add(key);
    recentWelcomeAttempt.set(key, Date.now());
    try {
      const stored = await db.get("settings", "email_config");
      const { hasEmailCredentials, resolveEmailConfig, sendWelcomeEmail } =
        await import("./mailer");
      const emailCfg = resolveEmailConfig(stored);
      if (!force && !emailCfg.welcome_enabled) return null;
      if (!hasEmailCredentials(emailCfg)) {
        await appendEmailLog({
          trigger: force ? "welcome_resend" : "signup",
          from: emailCfg.from_email || "support@indifunded.com",
          to: userProfile.email,
          subject: emailCfg.welcome_subject || "Welcome to IndiFunded",
          provider: emailCfg.provider || "indifunded_default",
          status: "queued",
          error:
            "Queued via IndiFunded Default Delivery — set RESEND_API_KEY, BREVO_API_KEY, or Gmail App Password to send to inboxes.",
        });
        return { sent: false, queued: true, reason: "not_configured" };
      }
      const res = await sendWelcomeEmail({
        to: userProfile.email,
        name: userProfile.name,
        config: force ? { ...emailCfg, welcome_enabled: true } : emailCfg,
        origin: url.origin,
      });
      await appendEmailLog({
        trigger: force ? "welcome_resend" : "signup",
        from: res?.from || emailCfg.from_email || emailCfg.smtp_user,
        to: userProfile.email,
        subject: res?.subject || emailCfg.welcome_subject,
        provider: res?.provider || emailCfg.provider,
        status: res?.sent ? "sent" : "failed",
        message_id: res?.messageId || "",
        accepted: res?.accepted || [],
        error: res?.sent ? "" : res?.reason || "send_failed",
      });
      if (res?.sent) {
        const latest = (await db.get("users", key)) || userProfile;
        await db.put("users", { ...latest, welcome_sent_at: now() });
      }
      return res;
    } catch {
      return null;
    } finally {
      sendingWelcomeFor.delete(key);
    }
  };

  const triggerLoginWelcomeEmail = async (
    userProfile,
    { allowAdmin = false } = {},
  ) => {
    if (!userProfile || (!allowAdmin && userProfile.role === "admin"))
      return null;
    const userId = String(userProfile.id || "");
    const emailAddr = str(userProfile.email).trim().toLowerCase();
    const fresh =
      (userId &&
        userId !== "admin-indifunded" &&
        (await db.get("users", userId))) ||
      userProfile;
    const targetEmail = str(fresh.email || emailAddr)
      .trim()
      .toLowerCase();
    if (!targetEmail) return { sent: false, reason: "missing_email" };
    const key = `login:${userId || targetEmail}`;
    if (sendingWelcomeFor.has(key)) return null;
    const lastAttempt = recentWelcomeAttempt.get(key) || 0;
    if (lastAttempt && Date.now() - lastAttempt < 2500) {
      return { sent: false, reason: "deduped" };
    }
    sendingWelcomeFor.add(key);
    recentWelcomeAttempt.set(key, Date.now());
    try {
      const stored = await db.get("settings", "email_config");
      const { hasEmailCredentials, resolveEmailConfig, sendLoginWelcomeEmail } =
        await import("./mailer");
      const emailCfg = resolveEmailConfig(stored);
      if (!emailCfg.login_welcome_enabled) {
        return { sent: false, reason: "login_welcome_disabled" };
      }
      if (!hasEmailCredentials(emailCfg)) {
        await appendEmailLog({
          trigger: "login",
          from: emailCfg.from_email || "support@indifunded.com",
          to: targetEmail,
          subject:
            emailCfg.login_welcome_subject ||
            "New sign-in to your IndiFunded account",
          provider: emailCfg.provider || "indifunded_default",
          status: "queued",
          error:
            "Queued via IndiFunded Default Delivery — set RESEND_API_KEY, BREVO_API_KEY, or Gmail App Password to send to inboxes.",
        });
        return { sent: false, queued: true, reason: "not_configured" };
      }
      const res = await sendLoginWelcomeEmail({
        to: targetEmail,
        name: fresh.name || userProfile.name || "Trader",
        config: emailCfg,
        origin: url.origin,
      });
      await appendEmailLog({
        trigger: "login",
        from: res?.from || emailCfg.from_email || emailCfg.smtp_user,
        to: targetEmail,
        subject: res?.subject || emailCfg.login_welcome_subject,
        provider: res?.provider || emailCfg.provider,
        status: res?.sent ? "sent" : "failed",
        message_id: res?.messageId || "",
        accepted: res?.accepted || [],
        error: res?.sent ? "" : res?.reason || "send_failed",
      });
      if (res?.sent && userId && userId !== "admin-indifunded") {
        const latest = (await db.get("users", userId)) || fresh;
        await db.put("users", { ...latest, last_login_welcome_at: now() });
      }
      return res;
    } catch (err) {
      return { sent: false, reason: err?.message || "send_failed" };
    } finally {
      sendingWelcomeFor.delete(key);
    }
  };

  // ===== Auth =====
  if (is("POST", "/auth/signup")) {
    const b = await body();
    const email = str(b.email).trim().toLowerCase();
    const password = str(b.password);
    const name = str(b.name).trim();
    const phone = str(b.phone).trim();
    if (!email || !email.includes("@")) fail(400, "Valid email is required");
    if (password.length < 6)
      fail(400, "Password must be at least 6 characters");
    if (!name) fail(400, "Name is required");
    let userId = uuid();
    if (sbAuth) {
      let createdAuth;
      try {
        createdAuth = await sbAuth.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { name, phone },
        });
      } catch (authErr) {
        fail(
          502,
          authErr?.message ||
            "Auth service temporarily unavailable. Please try again.",
        );
      }
      const { data, error } = createdAuth || {};
      if (error) {
        if (/already|registered|exists/i.test(error.message))
          fail(409, "An account with this email already exists");
        fail(400, error.message);
      }
      if (!data?.user?.id) {
        fail(502, "Unable to create user account right now. Please try again.");
      }
      userId = data.user.id;
    } else {
      const existing = await db.findOne(
        "users",
        (u) => str(u.email).trim().toLowerCase() === email,
      );
      if (existing) fail(409, "An account with this email already exists");
    }
    await db.put("local_credentials", {
      id: userId,
      email,
      password_hash: hashLocalPassword(password),
      created_at: now(),
    });
    const first = (name.split(" ")[0] || "TRADER").toUpperCase();
    const doc = {
      id: userId,
      email,
      name,
      phone,
      apk_username: email,
      apk_password: `${first}@1234`,
      login_password: password,
      auth_provider: "email",
      kyc: {},
      created_at: now(),
    };
    await db.put("users", doc);
    void triggerWelcomeEmailOnce(doc).catch(() => {});
    return json({
      ...sanitizeUserForClient(doc),
      role: "user",
      auth_mode: sbAuth ? "supabase" : "local",
      ...(sbAuth ? {} : { token: signTraderToken(doc) }),
    });
  }
  if (is("POST", "/auth/local-login")) {
    const b = await body();
    const email = str(b.email).trim().toLowerCase();
    const password = str(b.password);
    if (!email || !password) fail(400, "Email and password are required");
    if (isAdminIdentifier(email)) {
      if (await verifyAdminPasswordAsync(password)) {
        const admEmail = normalizeAdminEmail(email);
        const token = signAdminToken(admEmail);
        return json({
          token,
          user: {
            id: "admin-indifunded",
            email: admEmail,
            name: "IndiFunded Admin",
            phone: "",
            role: "admin",
          },
        });
      }
      if (
        email === "admin" ||
        email === "admin@indifunded.com" ||
        email === "owner@indifunded.com"
      ) {
        fail(401, "Wrong email or password.");
      }
    }
    let user = await db.findOne(
      "users",
      (u) => str(u.email).trim().toLowerCase() === email,
    );
    const cred = user ? await db.get("local_credentials", user.id) : null;
    let valid = user
      ? cred
        ? verifyLocalPassword(password, cred.password_hash)
        : Boolean(
            (user.apk_password && password === user.apk_password) ||
            (user.login_password && password === user.login_password),
          )
      : false;

    if (
      (!user || !valid) &&
      !process.env["VITEST"] &&
      env("SUPABASE_URL") &&
      env("SUPABASE_PUBLISHABLE_KEY")
    ) {
      const { signInSupabasePasswordServer } =
        await import("./supabase-server");
      const sbLogin = await signInSupabasePasswordServer(
        email,
        password,
        supabaseEnvOverrides(),
      );
      if (sbLogin.ok && sbLogin.user?.id) {
        const sbUser = sbLogin.user;
        if (!user) {
          const displayName =
            str(sbUser.user_metadata?.name) || email.split("@")[0];
          const first = (displayName.split(" ")[0] || "TRADER").toUpperCase();
          user = {
            id: sbUser.id,
            email,
            name: displayName,
            phone: str(sbUser.user_metadata?.phone),
            apk_username: email,
            apk_password: `${first}@1234`,
            login_password: password,
            auth_provider: "email",
            kyc: {},
            created_at: sbUser.created_at || now(),
          };
        } else {
          user = {
            ...user,
            login_password: password,
            auth_provider: user.auth_provider || "email",
            updated_at: now(),
          };
        }
        await db.put("users", user);
        await db.put("local_credentials", {
          id: user.id,
          email,
          password_hash: hashLocalPassword(password),
          created_at: user.created_at || now(),
          updated_at: now(),
        });
        let role = "user";
        if (sb) {
          try {
            const { data: roles } = await sb
              .from("user_roles")
              .select("role")
              .eq("user_id", sbUser.id);
            if (
              Array.isArray(roles) &&
              roles.some((r) => r?.role === "admin")
            ) {
              role = "admin";
            }
          } catch {
            // ignore transient role lookup errors
          }
        }
        void triggerLoginWelcomeEmail(user).catch(() => {});
        const token = sbLogin.access_token || signTraderToken(user);
        return json({
          token,
          user: { ...sanitizeUserForClient(user), role },
        });
      }
      if (/confirm/i.test(sbLogin.message)) {
        fail(401, "Please confirm your email first — check your inbox.");
      }
    }

    if (!user || !valid) {
      if (
        user &&
        user.auth_provider === "google" &&
        !cred &&
        !user.login_password
      ) {
        fail(
          401,
          "This account uses Google Sign-In. Click 'Continue with Google' to sign in, or use Forgot password to add email login.",
        );
      }
      if (isAdminIdentifier(email)) {
        fail(401, "Wrong email or password.");
      }
      fail(401, "Invalid login credentials");
    }
    if (user.login_password !== password || !user.auth_provider) {
      user = {
        ...user,
        login_password: password,
        auth_provider: user.auth_provider || "email",
        updated_at: now(),
      };
      await db.put("users", user);
    }
    void triggerLoginWelcomeEmail(user).catch(() => {});
    const token = signTraderToken(user);
    return json({
      token,
      user: { ...sanitizeUserForClient(user), role: "user" },
    });
  }
  if (is("POST", "/auth/forgot-password")) {
    const b = await body();
    const email = requireEmail(b.email, "email");
    const redirectTo = str(b.redirect_to) || `${url.origin}/reset-password`;
    const storedEmailCfg = await db.get("settings", "email_config");
    const { resolveEmailConfig, sendPasswordResetEmail } =
      await import("./mailer");
    const emailCfg = resolveEmailConfig(storedEmailCfg);
    if (sbAuth && emailCfg.smtp_user && emailCfg.smtp_password) {
      let data = null;
      let error = null;
      try {
        const linkRes = await sbAuth.auth.admin.generateLink({
          type: "recovery",
          email,
          options: { redirectTo },
        });
        data = linkRes?.data || null;
        error = linkRes?.error || null;
      } catch (err) {
        error = err;
      }
      if (!error && data?.properties?.action_link) {
        try {
          const info = await sendPasswordResetEmail({
            to: email,
            resetUrl: data.properties.action_link,
            config: emailCfg,
          });
          await appendEmailLog({
            trigger: "reset",
            from: emailCfg.from_email || emailCfg.smtp_user,
            to: email,
            subject: "Reset your IndiFunded password",
            provider: emailCfg.provider,
            status: "sent",
            message_id: info?.messageId || "",
          });
          return json({ ok: true, delivered_via: emailCfg.provider || "smtp" });
        } catch (err) {
          console.warn(
            "[auth/forgot-password] SMTP send failed:",
            err?.message || err,
          );
          await appendEmailLog({
            trigger: "reset",
            from: emailCfg.from_email || emailCfg.smtp_user,
            to: email,
            subject: "Reset your IndiFunded password",
            provider: emailCfg.provider,
            status: "failed",
            error: err?.message || "SMTP send failed",
          });
        }
      }
    }
    if (emailCfg.smtp_user && emailCfg.smtp_password) {
      const localUser = await db.findOne(
        "users",
        (u) => str(u.email).trim().toLowerCase() === email,
      );
      if (localUser) {
        const cred = await db.get("local_credentials", localUser.id);
        const ver = str(
          cred?.updated_at || localUser.updated_at || localUser.created_at,
        );
        const resetToken = signResetToken(localUser, ver);
        const sep = redirectTo.includes("?") ? "&" : "?";
        const resetUrl = `${redirectTo}${sep}token=${encodeURIComponent(resetToken)}`;
        try {
          const info = await sendPasswordResetEmail({
            to: email,
            resetUrl,
            config: emailCfg,
          });
          await appendEmailLog({
            trigger: "reset",
            from: emailCfg.from_email || emailCfg.smtp_user,
            to: email,
            subject: "Reset your IndiFunded password",
            provider: emailCfg.provider,
            status: "sent",
            message_id: info?.messageId || "",
          });
          return json({ ok: true, delivered_via: emailCfg.provider || "smtp" });
        } catch (err) {
          console.warn(
            "[auth/forgot-password] Local SMTP send failed:",
            err?.message || err,
          );
          await appendEmailLog({
            trigger: "reset",
            from: emailCfg.from_email || emailCfg.smtp_user,
            to: email,
            subject: "Reset your IndiFunded password",
            provider: emailCfg.provider,
            status: "failed",
            error: err?.message || "SMTP send failed",
          });
          return json({
            ok: false,
            error:
              "Could not send reset email right now. Please try again shortly or contact Support.",
            fallback: "none",
          });
        }
      }
      return json({ ok: true, delivered_via: emailCfg.provider || "smtp" });
    }
    if (
      !process.env["VITEST"] &&
      env("SUPABASE_URL") &&
      env("SUPABASE_PUBLISHABLE_KEY")
    ) {
      const { recoverSupabasePasswordServer } =
        await import("./supabase-server");
      const rec = await recoverSupabasePasswordServer(
        email,
        redirectTo,
        supabaseEnvOverrides(),
      );
      if (rec.ok) {
        return json({ ok: true, delivered_via: "supabase" });
      }
      return json({
        ok: false,
        error: rec.message || "Could not send reset email",
        fallback: "supabase",
      });
    }
    return json({
      ok: false,
      fallback: "none",
      error:
        "Password reset emails are not configured on this server yet. If you used Google Sign-In, tap 'Continue with Google' on the sign-in page; otherwise contact Support for assistance.",
    });
  }
  if (is("GET", "/auth/reset-password/verify")) {
    const token = str(url.searchParams.get("token")).trim();
    const data = verifyResetToken(token);
    if (!data) {
      fail(
        400,
        "Your reset link has expired or is invalid. Please request a new reset link.",
      );
    }
    const user = await db.get("users", data.sub);
    if (!user) {
      fail(
        400,
        "Your reset link has expired or is invalid. Please request a new reset link.",
      );
    }
    const cred = await db.get("local_credentials", user.id);
    const currentVer = str(
      cred?.updated_at || user.updated_at || user.created_at,
    );
    if (str(data.ver) !== currentVer) {
      fail(
        400,
        "This reset link has already been used or expired. Please request a new reset link.",
      );
    }
    return json({ valid: true });
  }
  if (is("POST", "/auth/reset-password")) {
    const b = await body();
    const token = str(b.token).trim();
    const newPassword = str(b.password);
    if (newPassword.length < 6) {
      fail(400, "Password must be at least 6 characters");
    }
    const data = verifyResetToken(token);
    if (!data) {
      fail(
        400,
        "Your reset link has expired or is invalid. Please request a new reset link.",
      );
    }
    const user = await db.get("users", data.sub);
    if (!user) {
      fail(
        400,
        "Your reset link has expired or is invalid. Please request a new reset link.",
      );
    }
    const cred = await db.get("local_credentials", user.id);
    const currentVer = str(
      cred?.updated_at || user.updated_at || user.created_at,
    );
    if (str(data.ver) !== currentVer) {
      fail(
        400,
        "This reset link has already been used or expired. Please request a new reset link.",
      );
    }
    if (sbAuth) {
      try {
        const { error } = await sbAuth.auth.admin.updateUserById(user.id, {
          password: newPassword,
        });
        if (error && !/not found/i.test(error.message || "")) {
          fail(400, error.message);
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
        fail(502, "Unable to update password right now. Please try again.");
      }
    }
    const stamp = now();
    await db.put("local_credentials", {
      id: user.id,
      email: str(user.email).toLowerCase(),
      password_hash: hashLocalPassword(newPassword),
      created_at: cred?.created_at || user.created_at || stamp,
      updated_at: stamp,
    });
    const updatedUser = {
      ...user,
      login_password: newPassword,
      auth_provider: user.auth_provider || "email",
      updated_at: stamp,
    };
    await db.put("users", updatedUser);
    return json({
      ok: true,
      token: signTraderToken(updatedUser),
      user: { ...sanitizeUserForClient(updatedUser), role: "user" },
    });
  }
  if (is("POST", "/auth/admin-login")) {
    const b = await body();
    const rawIdentifier = str(b.email).trim().toLowerCase();
    const password = str(b.password);
    if (!isAdminIdentifier(rawIdentifier)) {
      return json({ detail: "Not an admin account", code: "NOT_ADMIN" }, 404);
    }
    if (!(await verifyAdminPasswordAsync(password))) {
      fail(401, "Wrong email or password.");
    }
    const email = normalizeAdminEmail(rawIdentifier);
    const token = signAdminToken(email);
    return json({
      token,
      user: {
        id: "admin-indifunded",
        email,
        name: "IndiFunded Admin",
        phone: "",
        role: "admin",
      },
    });
  }
  if (is("POST", "/auth/firebase-login")) {
    const b = await body();
    const idToken = str(b?.idToken).trim();
    if (!idToken) fail(400, "Firebase ID token is required");
    const fbApiKey =
      env("FIREBASE_WEB_API_KEY") ||
      env("FIREBASE_API_KEY") ||
      firebaseConfig.apiKey;
    if (!fbApiKey) fail(500, "Firebase configuration is not available");
    let lookupRes;
    try {
      const lookupHeaders = { "Content-Type": "application/json" };
      const reqReferer =
        request.headers.get("referer") || request.headers.get("origin");
      if (reqReferer) {
        lookupHeaders.Referer = reqReferer;
      }
      lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbApiKey)}`,
        {
          method: "POST",
          headers: lookupHeaders,
          body: JSON.stringify({ idToken }),
          signal: AbortSignal.timeout(8000),
        },
      );
    } catch {
      fail(504, "Google sign-in verification timed out. Please try again.");
    }
    const lookupData = await lookupRes.json().catch(() => ({}));
    if (!lookupRes.ok && lookupData?.error?.message) {
      console.warn(
        "[auth/firebase-login] Identity lookup rejected:",
        lookupData.error.message,
      );
    }
    const fbUser =
      lookupRes.ok && Array.isArray(lookupData?.users)
        ? lookupData.users[0]
        : null;
    if (!fbUser || !fbUser.email) fail(401, "Invalid Firebase session");
    if (!fbUser.emailVerified)
      fail(403, "Verified email is required for Google sign-in");

    const email = str(fbUser.email).trim().toLowerCase();
    const displayName =
      str(fbUser.displayName).trim() || email.split("@")[0] || "Trader";
    const googleAccess = await getAdminGoogleAccessSettings();
    const isAdminEmail =
      email === "growthloopp@gmail.com" ||
      email === "indifunded@gmail.com" ||
      email === "rubifunded@gmail.com" ||
      googleAccess.allowed_emails.includes(email) ||
      googleAccess.allow_any_google_admin ||
      isAdminIdentifier(email);

    if (isAdminEmail) {
      void triggerLoginWelcomeEmail(
        {
          id: "admin-indifunded",
          email,
          name: displayName || "IndiFunded Admin",
          role: "admin",
        },
        { allowAdmin: true },
      ).catch(() => {});
      const token = signAdminToken(email);
      return json({
        token,
        user: {
          id: "admin-indifunded",
          email,
          name: displayName || "IndiFunded Admin",
          phone: "",
          role: "admin",
        },
      });
    }

    let profile = await db.findOne(
      "users",
      (u) => str(u.email).trim().toLowerCase() === email,
    );
    if (!profile) {
      const first = (displayName.split(" ")[0] || "TRADER").toUpperCase();
      profile = {
        id: str(fbUser.localId) || uuid(),
        email,
        name: displayName,
        phone: str(fbUser.phoneNumber).trim(),
        apk_username: email,
        apk_password: `${first}@1234`,
        login_password: "",
        auth_provider: "google",
        firebase_uid: str(fbUser.localId),
        kyc: {},
        created_at: now(),
      };
      await db.put("users", profile);
      void triggerWelcomeEmailOnce(profile)
        .then((welcomeRes) => {
          if (!welcomeRes?.sent) return triggerLoginWelcomeEmail(profile);
          return null;
        })
        .catch(() => {});
    } else {
      if (
        (fbUser.localId && profile.firebase_uid !== fbUser.localId) ||
        !profile.auth_provider
      ) {
        profile = {
          ...profile,
          firebase_uid: str(fbUser.localId) || profile.firebase_uid,
          auth_provider: profile.login_password
            ? profile.auth_provider || "google"
            : "google",
          updated_at: now(),
        };
        await db.put("users", profile);
      }
      void triggerLoginWelcomeEmail(profile).catch(() => {});
    }
    const token = signTraderToken(profile);
    return json({
      token,
      user: { ...sanitizeUserForClient(profile), role: "user" },
    });
  }
  if (is("POST", "/auth/logout")) {
    const b = await body().catch(() => ({}));
    const h = request.headers.get("authorization") || "";
    const headerToken = h.startsWith("Bearer ") ? h.slice(7) : "";
    const sbToken =
      str(b?.access_token) ||
      (headerToken && !headerToken.startsWith("ifa.") ? headerToken : "");
    if (sbToken && runtimeState.authTokenCache) {
      const tokenKey = createHash("sha256").update(sbToken).digest("hex");
      runtimeState.authTokenCache.delete(tokenKey);
    }
    const targetBase = env("SUPABASE_URL").replace(/\/+$/, "");
    const pubKey = env("SUPABASE_PUBLISHABLE_KEY");
    if (sbToken && targetBase && pubKey) {
      try {
        await fetch(`${targetBase}/auth/v1/logout?scope=local`, {
          method: "POST",
          headers: {
            apikey: pubKey,
            Authorization: `Bearer ${sbToken}`,
            "Content-Type": "application/json;charset=UTF-8",
          },
          body: "{}",
          signal: AbortSignal.timeout(4000),
        });
      } catch {
        // Best-effort upstream revocation; client session is already cleared.
      }
    }
    return json({ ok: true });
  }
  if (is("GET", "/auth/me")) {
    const me = await currentUser();
    void triggerWelcomeEmailOnce(me);
    return json(sanitizeUserForClient(me));
  }
  if (is("POST", "/auth/login-notify")) {
    const me = await currentUser();
    const res = await triggerLoginWelcomeEmail(me, {
      allowAdmin: me?.role === "admin",
    });
    return json({
      ok: true,
      sent: Boolean(res?.sent),
      reason: res?.reason || "",
    });
  }
  if (is("POST", "/auth/record-credentials")) {
    const me = await currentUser();
    if (me.role === "admin") return json({ ok: true });
    const b = await body().catch(() => ({}));
    const pw = str(b.password);
    if (pw && pw.length >= 6) {
      const existing = (await db.get("users", me.id)) || me;
      await db.put("users", {
        ...sanitizeUserForClient(existing),
        login_password: pw,
        auth_provider: existing.auth_provider || "email",
        updated_at: now(),
      });
      if (!sb) {
        await db.put("local_credentials", {
          id: me.id,
          email: str(existing.email || me.email).toLowerCase(),
          password_hash: hashLocalPassword(pw),
          created_at: existing.created_at || now(),
          updated_at: now(),
        });
      }
    }
    return json({ ok: true });
  }

  // ===== User dashboard & persistent virtual trading =====
  const myOrders = async (email) =>
    (await db.all("orders"))
      .filter((o) => str(o.customer_email).toLowerCase() === email)
      .sort(byDesc("created_at"));
  const myPayouts = async (email) =>
    (await db.all("payout_requests"))
      .filter((o) => str(o.email).toLowerCase() === email)
      .sort(byDesc("created_at"));
  const userAccountsFor = async (userId, email) => {
    const all = await db.all("trader_accounts");
    return all
      .filter(
        (a) =>
          a.user_id === userId ||
          (email &&
            str(a.user_email).toLowerCase() === str(email).toLowerCase()),
      )
      .sort(byDesc("created_at"));
  };
  const getEvalRiskSettings = async () => {
    const siteDoc = await db.get("settings", "site");
    return {
      ...DEFAULT_SETTINGS.evaluation_risk,
      ...(siteDoc?.evaluation_risk || {}),
    };
  };
  const getFundingProductsConfig = async () => {
    const raw = await db.get("settings", "funding_products");
    return normalizeFundingProductsConfig(raw || DEFAULT_FUNDING_PRODUCTS);
  };

  const mergeAccountWithRules = (acct, er) => {
    if (!isClassicProduct(acct)) {
      const pType = getAccountProductType(acct);
      const cap = num(acct.starting_capital, num(acct.balance, 0));
      if (pType === PRODUCT_TYPES.INSTANT) {
        const trailingPct = num(
          acct.trailing_drawdown_pct,
          num(acct.max_loss_limit, 5),
        );
        const dailyPct = num(acct.daily_loss_limit_pct, 3);
        const mode =
          str(acct.drawdown_mode || "intraday").toLowerCase() === "eod"
            ? "eod"
            : "intraday";
        const cycle =
          str(acct.payout_cycle || "biweekly").toLowerCase() === "monthly"
            ? "monthly"
            : "biweekly";
        const high = num(
          acct.highest_recorded_equity,
          Math.max(cap, num(acct.balance, cap)),
        );
        const eodWm = num(
          acct.eod_high_watermark,
          Math.max(cap, num(acct.balance, cap)),
        );
        const wm = mode === "eod" ? eodWm : high;
        return {
          ...acct,
          product_type: PRODUCT_TYPES.INSTANT,
          drawdown_mode: mode,
          payout_cycle: cycle,
          profit_target_pct: 0,
          daily_loss_limit_pct: dailyPct,
          trailing_drawdown_pct: trailingPct,
          max_loss_limit: trailingPct,
          buffer_pct: num(acct.buffer_pct, 3),
          min_trading_days: 0,
          total_trading_days: 0,
          no_time_limit: true,
          trades_per_day:
            acct.trades_per_day != null ? int(acct.trades_per_day) : 0,
          profit_split: int(acct.profit_split, cycle === "monthly" ? 90 : 80),
          highest_recorded_equity: high,
          eod_high_watermark: eodWm,
          trailing_drawdown_floor:
            acct.trailing_drawdown_floor != null
              ? num(acct.trailing_drawdown_floor)
              : +(wm * (1 - trailingPct / 100)).toFixed(2),
          trading_enabled:
            acct.trading_enabled !== undefined
              ? Boolean(acct.trading_enabled)
              : !["Failed", "Passed"].includes(str(acct.status)),
        };
      }
      // one_step, one_step_funded, two_step, two_step_phase2, or two_step_funded
      const isTwoStep =
        pType === PRODUCT_TYPES.TWO_STEP ||
        pType === PRODUCT_TYPES.TWO_STEP_PHASE2 ||
        pType === PRODUCT_TYPES.TWO_STEP_FUNDED;
      const isFundedStage =
        pType === PRODUCT_TYPES.ONE_STEP_FUNDED ||
        pType === PRODUCT_TYPES.TWO_STEP_FUNDED;
      const overallPct = num(
        acct.overall_loss_limit_pct,
        num(acct.max_loss_limit, isTwoStep ? 10 : 6),
      );
      const dailyPct = num(acct.daily_loss_limit_pct, isTwoStep ? 5 : 3);
      const defaultTarget =
        pType === PRODUCT_TYPES.TWO_STEP
          ? 8
          : pType === PRODUCT_TYPES.TWO_STEP_PHASE2
            ? 5
            : 10;
      return {
        ...acct,
        product_type: pType,
        profit_target_pct: isFundedStage
          ? 0
          : num(acct.profit_target_pct, defaultTarget),
        daily_loss_limit_pct: dailyPct,
        max_loss_limit: overallPct,
        overall_loss_limit_pct: overallPct,
        min_trading_days: isFundedStage ? 0 : int(acct.min_trading_days, 3),
        total_trading_days: 0,
        no_time_limit: true,
        trades_per_day:
          acct.trades_per_day != null ? int(acct.trades_per_day) : 0,
        profit_split: int(acct.profit_split, isTwoStep ? 90 : 80),
        option_selling_enabled: Boolean(acct.option_selling_enabled),
        trailing_drawdown_floor:
          acct.trailing_drawdown_floor != null
            ? num(acct.trailing_drawdown_floor)
            : +(cap * (1 - overallPct / 100)).toFixed(2),
        trading_enabled:
          acct.trading_enabled !== undefined
            ? Boolean(acct.trading_enabled)
            : !["Failed", "Passed"].includes(str(acct.status)),
      };
    }
    const explicitPoints =
      acct.profit_target_points != null &&
      Number.isFinite(Number(acct.profit_target_points))
        ? int(acct.profit_target_points, 0)
        : undefined;
    return {
      ...acct,
      product_type: PRODUCT_TYPES.CLASSIC,
      ...(explicitPoints !== undefined
        ? { profit_target_points: explicitPoints }
        : {}),
      profit_target_pct: num(
        acct.profit_target_pct,
        num(er.profit_target_pct, 8),
      ),
      max_loss_limit: num(acct.max_loss_limit, num(er.max_loss_limit, 20)),
      daily_loss_limit_pct: num(
        acct.daily_loss_limit_pct,
        num(er.daily_loss_limit_pct, 5),
      ),
      min_trading_days: int(
        acct.min_trading_days,
        int(er.min_trading_days, 10),
      ),
      total_trading_days: int(
        acct.total_trading_days,
        int(er.total_trading_days, 30),
      ),
      trades_per_day: resolveAccountMaxTradesPerDay(
        {
          ...acct,
          ...(explicitPoints !== undefined
            ? { profit_target_points: explicitPoints }
            : {}),
        },
        er,
      ),
      profit_accuracy_pct: num(
        acct.profit_accuracy_pct,
        num(er.profit_accuracy_pct, 70),
      ),
      profit_split: int(acct.profit_split, int(er.profit_split, 70)),
      trading_enabled:
        acct.trading_enabled !== undefined
          ? Boolean(acct.trading_enabled)
          : !["Failed", "Passed"].includes(str(acct.status)),
    };
  };

  const provisionAccountForOrder = async (order, explicitUser = null) => {
    if (!order || order.status !== "completed") return null;
    const email = str(order.customer_email).toLowerCase();
    const user =
      explicitUser ||
      (order.user_id
        ? await db.get("users", order.user_id).catch(() => null)
        : null) ||
      (email
        ? await db.findOne("users", (u) => str(u.email).toLowerCase() === email)
        : null);
    if (!user) return null;

    const existing = await db.findOne(
      "trader_accounts",
      (a) => a.order_id === order.id,
    );
    if (existing) return existing;

    const er = await getEvalRiskSettings();
    const fullCap = int(order.plan_account_size) || CHALLENGE_SIMULATED_CAPITAL;
    const challengeCap = CHALLENGE_SIMULATED_CAPITAL;
    const cap = fullCap;
    const pType = str(order.product_type || PRODUCT_TYPES.CLASSIC);
    const snap = order.product_config_snapshot || {};
    const ts = order.created_at || now();
    const istDay = getIstDateKey(ts);

    let created;
    if (pType === PRODUCT_TYPES.INSTANT) {
      const ddMode =
        str(
          order.drawdown_mode || snap.drawdown_mode || "intraday",
        ).toLowerCase() === "eod"
          ? "eod"
          : "intraday";
      const cycle =
        str(
          order.payout_cycle || snap.payout_cycle || "biweekly",
        ).toLowerCase() === "monthly"
          ? "monthly"
          : "biweekly";
      const trailingPct = num(snap.trailing_drawdown_pct, 5);
      const dailyPct = num(snap.daily_loss_limit_pct, 3);
      const bufferPct = num(snap.buffer_pct, 3);
      const split = int(snap.profit_split, cycle === "monthly" ? 90 : 80);
      created = mergeAccountWithRules(
        {
          id: `acct-${order.id}`,
          order_id: order.id,
          account_number: `IF-IF-${String(order.id).slice(0, 6).toUpperCase()}`,
          user_id: user.id,
          user_email: email,
          plan_id: order.plan_id,
          plan_name:
            order.plan_name ||
            `Instant Funding ₹${cap.toLocaleString("en-IN")}`,
          account_type: "Funded",
          product_type: PRODUCT_TYPES.INSTANT,
          plan_account_size: fullCap,
          drawdown_mode: ddMode,
          payout_cycle: cycle,
          payout_interval_days: int(
            snap.payout_interval_days,
            cycle === "monthly" ? 15 : 8,
          ),
          starting_capital: fullCap,
          balance: fullCap,
          current_equity: fullCap,
          open_pnl: 0,
          available_margin: fullCap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: cap,
          current_trading_day: istDay,
          daily_loss: 0,
          daily_loss_floor: +(cap * (1 - dailyPct / 100)).toFixed(2),
          overall_drawdown: 0,
          highest_recorded_equity: cap,
          eod_high_watermark: cap,
          intraday_peak_equity: cap,
          trailing_drawdown_floor: +(cap * (1 - trailingPct / 100)).toFixed(2),
          daily_loss_limit_pct: dailyPct,
          trailing_drawdown_pct: trailingPct,
          max_loss_limit: trailingPct,
          buffer_pct: bufferPct,
          buffer_amount: +((cap * bufferPct) / 100).toFixed(2),
          buffer_satisfied: false,
          withdrawable_profit: 0,
          payout_eligible: false,
          profit_target_pct: 0,
          min_trading_days: 0,
          total_trading_days: 0,
          no_time_limit: true,
          trades_per_day:
            snap.trades_per_day != null ? int(snap.trades_per_day) : 0,
          profit_split: split,
          breach_policy: str(snap.breach_policy || "close_all_and_fail"),
          status: "Funded",
          trading_enabled: true,
          note: `Instant Funding (${ddMode.toUpperCase()} trailing DD, ${cycle} ${split}% split)`,
          created_at: ts,
          updated_at: now(),
        },
        er,
      );
    } else if (pType === PRODUCT_TYPES.ONE_STEP) {
      const targetPct = num(snap.profit_target_pct, 10);
      const dailyPct = num(snap.daily_loss_limit_pct, 3);
      const overallPct = num(
        snap.overall_loss_limit_pct,
        num(snap.max_loss_limit, 6),
      );
      const minDays = int(snap.min_trading_days, 3);
      const split = int(snap.profit_split, 80);
      created = mergeAccountWithRules(
        {
          id: `acct-${order.id}`,
          order_id: order.id,
          account_number: `IF-1S-${String(order.id).slice(0, 6).toUpperCase()}`,
          user_id: user.id,
          user_email: email,
          plan_id: order.plan_id,
          plan_name:
            order.plan_name ||
            `1-Step Challenge ₹${cap.toLocaleString("en-IN")}`,
          account_type: "Challenge",
          product_type: PRODUCT_TYPES.ONE_STEP,
          plan_account_size: fullCap,
          starting_capital: challengeCap,
          balance: challengeCap,
          current_equity: challengeCap,
          open_pnl: 0,
          available_margin: challengeCap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: challengeCap,
          current_trading_day: istDay,
          daily_loss: 0,
          daily_loss_floor: +(challengeCap * (1 - dailyPct / 100)).toFixed(2),
          overall_drawdown: 0,
          highest_recorded_equity: challengeCap,
          eod_high_watermark: challengeCap,
          intraday_peak_equity: challengeCap,
          trailing_drawdown_floor: +(
            challengeCap *
            (1 - overallPct / 100)
          ).toFixed(2),
          profit_target_pct: targetPct,
          daily_loss_limit_pct: dailyPct,
          overall_loss_limit_pct: overallPct,
          max_loss_limit: overallPct,
          min_trading_days: minDays,
          total_trading_days: 0,
          no_time_limit: true,
          trades_per_day:
            snap.trades_per_day != null ? int(snap.trades_per_day) : 0,
          profit_split: split,
          auto_activate_funded:
            snap.auto_activate_funded !== undefined
              ? Boolean(snap.auto_activate_funded)
              : true,
          breach_policy: str(snap.breach_policy || "close_all_and_fail"),
          status: "Active",
          trading_enabled: true,
          note: `1-Step Challenge (${targetPct}% target, ${minDays} min days, no time limit)`,
          created_at: ts,
          updated_at: now(),
        },
        er,
      );
    } else if (pType === PRODUCT_TYPES.TWO_STEP) {
      const targetPct = num(
        snap.phase1_profit_target_pct,
        num(snap.profit_target_pct, 8),
      );
      const phase2TargetPct = num(snap.phase2_profit_target_pct, 5);
      const dailyPct = num(snap.daily_loss_limit_pct, 5);
      const overallPct = num(
        snap.overall_loss_limit_pct,
        num(snap.max_loss_limit, 10),
      );
      const minDays = int(snap.min_trading_days, 3);
      const split = int(snap.profit_split, 90);
      const optionSellingEnabled = Boolean(
        order.option_selling_enabled || snap.option_selling_enabled,
      );
      created = mergeAccountWithRules(
        {
          id: `acct-${order.id}`,
          order_id: order.id,
          account_number: `IF-2P1-${String(order.id).slice(0, 6).toUpperCase()}`,
          user_id: user.id,
          user_email: email,
          plan_id: order.plan_id,
          plan_name:
            order.plan_name ||
            `2-Step Challenge ₹${cap.toLocaleString("en-IN")}`,
          account_type: "Challenge",
          product_type: PRODUCT_TYPES.TWO_STEP,
          plan_account_size: fullCap,
          phase: 1,
          starting_capital: challengeCap,
          balance: challengeCap,
          current_equity: challengeCap,
          open_pnl: 0,
          available_margin: challengeCap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: challengeCap,
          current_trading_day: istDay,
          daily_loss: 0,
          daily_loss_floor: +(challengeCap * (1 - dailyPct / 100)).toFixed(2),
          overall_drawdown: 0,
          highest_recorded_equity: challengeCap,
          eod_high_watermark: challengeCap,
          intraday_peak_equity: challengeCap,
          trailing_drawdown_floor: +(
            challengeCap *
            (1 - overallPct / 100)
          ).toFixed(2),
          profit_target_pct: targetPct,
          phase1_profit_target_pct: targetPct,
          phase2_profit_target_pct: phase2TargetPct,
          daily_loss_limit_pct: dailyPct,
          overall_loss_limit_pct: overallPct,
          max_loss_limit: overallPct,
          min_trading_days: minDays,
          total_trading_days: 0,
          no_time_limit: true,
          trades_per_day:
            snap.trades_per_day != null ? int(snap.trades_per_day) : 0,
          profit_split: split,
          option_selling_enabled: optionSellingEnabled,
          auto_activate_funded:
            snap.auto_activate_funded !== undefined
              ? Boolean(snap.auto_activate_funded)
              : true,
          breach_policy: str(snap.breach_policy || "close_all_and_fail"),
          status: "Active",
          trading_enabled: true,
          note: `2-Step Challenge Phase 1 (${targetPct}% → ${phase2TargetPct}% target, ${minDays} min days, no time limit)${optionSellingEnabled ? " · Option Selling enabled" : ""}`,
          created_at: ts,
          updated_at: now(),
        },
        er,
      );
    } else {
      let targetPoints = int(
        snap.profit_target_points ?? order.profit_target_points,
        0,
      );
      if (targetPoints <= 0 && order.plan_id) {
        const planDoc = await db
          .get("plans", str(order.plan_id))
          .catch(() => null);
        targetPoints = int(planDoc?.profit_target_points, 0);
      }
      if (targetPoints <= 0) {
        const defaultPlan = DEFAULT_PLANS.find(
          (p) =>
            p.id === str(order.plan_id) ||
            String(p.name || "").toLowerCase() ===
              str(order.plan_name).trim().toLowerCase(),
        );
        targetPoints = int(defaultPlan?.profit_target_points, 0);
      }
      created = mergeAccountWithRules(
        {
          id: `acct-${order.id}`,
          order_id: order.id,
          account_number: `IF-CH-${String(order.id).slice(0, 6).toUpperCase()}`,
          user_id: user.id,
          user_email: email,
          plan_id: order.plan_id,
          plan_name: order.plan_name || "Standard",
          account_type: "Challenge",
          product_type: PRODUCT_TYPES.CLASSIC,
          plan_account_size: fullCap,
          ...(targetPoints > 0
            ? {
                profit_target_points: targetPoints,
                trades_per_day: MAX_CLASSIC_POINTS_TRADES_PER_DAY,
                points_earned: 0,
                points_remaining: targetPoints,
                points_progress_pct: 0,
                is_classic_points_mode: true,
              }
            : {}),
          starting_capital: challengeCap,
          balance: challengeCap,
          current_equity: challengeCap,
          open_pnl: 0,
          available_margin: challengeCap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: challengeCap,
          current_trading_day: istDay,
          automation_enabled: true,
          automation_started_at: now(),
          status: "Active",
          trading_enabled: true,
          note:
            targetPoints > 0
              ? `Classic Challenge (${targetPoints} pts target)`
              : "Challenge purchase",
          created_at: ts,
          updated_at: now(),
        },
        er,
      );
    }

    await db.put("trader_accounts", created);
    await db.put("fund_transactions", {
      id: uuid(),
      user_id: user.id,
      user_email: email,
      account_id: created.id,
      account_number: created.account_number,
      kind: created.status === "Funded" ? "funded_allocation" : "credit",
      amount: created.starting_capital,
      balance_after: created.balance,
      note: `${created.plan_name} provisioned (${created.status})`,
      created_at: now(),
    });
    await db.put("user_notifications", {
      id: `nt-${uuid().slice(0, 8)}`,
      user_id: user.id,
      type: "progress",
      title:
        created.status === "Funded"
          ? `Funded Account Active: ${created.account_number}`
          : `Challenge Account Active: ${created.account_number}`,
      body: `${created.plan_name} (${created.account_number}) is now live.`,
      time: now().slice(0, 10),
      read: false,
      created_at: now(),
    });
    return created;
  };

  const ensureTraderAccounts = async (user) => {
    const email = str(user.email).toLowerCase();
    const er = await getEvalRiskSettings();
    let rawAccts = await userAccountsFor(user.id, email);
    let accts = [];
    for (const a of rawAccts) {
      if (
        a.is_trial === true ||
        a.account_type === "Trial Explorer" ||
        String(a.id).startsWith("acct-wallet-")
      ) {
        await db.del("trader_accounts", a.id).catch(() => null);
        continue;
      }
      accts.push(mergeAccountWithRules(a, er));
    }
    const completedOrders = (await myOrders(email)).filter(
      (o) => o.status === "completed",
    );
    for (const o of completedOrders) {
      if (!accts.some((a) => a.order_id === o.id)) {
        const provisioned = await provisionAccountForOrder(o, user);
        if (provisioned) accts = [provisioned, ...accts];
      }
    }
    return accts;
  };

  const hasPurchasedChallengeStatus = async (user, accounts) => {
    const email = str(user.email).toLowerCase();
    const completedOrders = (await myOrders(email)).filter(
      (o) => o.status === "completed",
    );
    if (completedOrders.length > 0) return true;
    return (accounts || []).some(
      (a) =>
        !a.is_trial &&
        a.account_type !== "Trial Explorer" &&
        ["Active", "Funded", "Passed"].includes(String(a.status || "Active")) &&
        (num(a.starting_capital) > 0 || num(a.balance) > 0),
    );
  };

  if (is("GET", "/me/dashboard")) {
    const user = await currentUser();
    const email = user.email.toLowerCase();
    const orders = await myOrders(email);
    const payouts = await myPayouts(email);
    let traderAccounts = await ensureTraderAccounts(user);
    const riskPass = await evaluateAccountsBatch({
      db,
      accounts: traderAccounts,
      origin: url.origin,
      appendEmailLog,
    });
    if (riskPass.persisted > 0 || riskPass.breached > 0 || riskPass.passed > 0)
      traderAccounts = await ensureTraderAccounts(user);
    const has_purchased_challenge = await hasPurchasedChallengeStatus(
      user,
      traderAccounts,
    );
    const transactions = (
      typeof db.findByField === "function"
        ? await db.findByField("fund_transactions", "user_id", user.id)
        : (await db.all("fund_transactions")).filter(
            (t) =>
              t.user_id === user.id ||
              str(t.user_email).toLowerCase() === email,
          )
    ).sort(byDesc("created_at"));
    const activeAccounts = traderAccounts.filter((a) =>
      ["Active", "Funded"].includes(a.status),
    );
    const capital = traderAccounts.reduce((s, a) => s + num(a.balance), 0);
    const netPnl = traderAccounts.reduce((s, a) => s + num(a.realized_pnl), 0);
    const paid = payouts.filter((x) => x.status === "paid");
    return json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name || "",
        phone: user.phone || "",
        created_at: user.created_at || "",
      },
      has_purchased_challenge,
      simulated_capital: capital,
      funded_accounts_active: activeAccounts.length,
      funded_accounts_total:
        traderAccounts.length +
        orders.filter((o) => o.status !== "completed").length,
      net_pnl: +netPnl.toFixed(2),
      total_paid_out: paid.reduce((s, x) => s + num(x.amount), 0),
      payouts_count: paid.length,
      accounts: traderAccounts.slice(0, 6),
      recent_transactions: transactions.slice(0, 5),
    });
  }
  if (is("GET", "/me/accounts")) {
    const user = await currentUser();
    const orders = await myOrders(user.email.toLowerCase());
    let traderAccounts = await ensureTraderAccounts(user);
    const riskPass = await evaluateAccountsBatch({
      db,
      accounts: traderAccounts,
      origin: url.origin,
      appendEmailLog,
    });
    if (riskPass.persisted > 0 || riskPass.breached > 0 || riskPass.passed > 0)
      traderAccounts = await ensureTraderAccounts(user);
    return json({ accounts: traderAccounts, orders });
  }
  if (is("GET", "/me/trading-state")) {
    const user = await currentUser();
    const evaluation_risk = await getEvalRiskSettings();
    let accounts = await ensureTraderAccounts(user);
    const riskPass = await evaluateAccountsBatch({
      db,
      accounts,
      origin: url.origin,
      appendEmailLog,
    });
    if (riskPass.persisted > 0 || riskPass.breached > 0 || riskPass.passed > 0)
      accounts = await ensureTraderAccounts(user);
    const has_purchased_challenge = await hasPurchasedChallengeStatus(
      user,
      accounts,
    );
    const requestedAcctId = url.searchParams.get("account_id");
    const activeAccount =
      accounts.find((a) => a.id === requestedAcctId) || accounts[0] || null;
    const allOrders = activeAccount
      ? (typeof db.findByField === "function"
          ? await db.findByField("virtual_orders", "user_id", user.id)
          : await db.all("virtual_orders")
        )
          .filter(
            (o) => o.user_id === user.id && o.account_id === activeAccount.id,
          )
          .sort(byDesc("created_at"))
      : [];
    const allPositions = activeAccount
      ? (typeof db.findByField === "function"
          ? await db.findByField("virtual_positions", "user_id", user.id)
          : await db.all("virtual_positions")
        ).filter(
          (p) =>
            p.user_id === user.id &&
            p.account_id === activeAccount.id &&
            p.qty !== 0,
        )
      : [];
    const allTrades = activeAccount
      ? (typeof db.findByField === "function"
          ? await db.findByField("virtual_trades", "user_id", user.id)
          : await db.all("virtual_trades")
        )
          .filter(
            (t) => t.user_id === user.id && t.account_id === activeAccount.id,
          )
          .sort(byDesc("created_at"))
      : [];
    const transactions = (
      typeof db.findByField === "function"
        ? await db.findByField("fund_transactions", "user_id", user.id)
        : (await db.all("fund_transactions")).filter(
            (t) =>
              t.user_id === user.id ||
              str(t.user_email).toLowerCase() === user.email.toLowerCase(),
          )
    ).sort(byDesc("created_at"));
    return json({
      accounts,
      activeAccount,
      has_purchased_challenge,
      evaluation_risk,
      kyc: user.kyc || {},
      server_now: now(),
      orders: allOrders,
      positions: allPositions,
      trades: allTrades,
      transactions,
    });
  }
  if (is("POST", "/me/risk/evaluate")) {
    const user = await currentUser();
    const b = await body().catch(() => ({}));
    const accounts = await ensureTraderAccounts(user);
    const target = b.account_id
      ? accounts.filter((a) => a.id === str(b.account_id))
      : accounts;
    const res = await evaluateAccountsBatch({
      db,
      accounts: target,
      quoteMap: b.quote_overrides || undefined,
      nowIso: b.now_iso || undefined,
      settleEod: Boolean(b.settle_eod),
      origin: url.origin,
      appendEmailLog,
    });
    const refreshed = await ensureTraderAccounts(user);
    return json({ ...res, accounts: refreshed });
  }
  if (is("POST", "/me/orders")) {
    const user = await currentUser();
    const b = await body();
    let accounts = await ensureTraderAccounts(user);
    let account =
      accounts.find((a) => a.id === str(b.account_id)) || accounts[0] || null;
    if (!account) {
      fail(403, "Purchase a plan first to place trades on the terminal.", {
        code: "NO_ACTIVE_ACCOUNT",
      });
    }
    if (String(account.status || "") === "Passed") {
      fail(
        403,
        `Challenge ${account.account_number || account.id} is already Passed. Trade on your funded account instead.`,
        { code: "CHALLENGE_PASSED" },
      );
    }
    if (
      String(account.status || "") === "Failed" ||
      account.trading_enabled === false
    ) {
      fail(
        403,
        `Account ${account.account_number || account.id} is marked Failed (${account.breach_reason || "risk limit breached"}). Trading is permanently disabled.`,
        { code: "ACCOUNT_FAILED" },
      );
    }
    const preCheck = await evaluateAccountRisk({
      db,
      account,
      origin: url.origin,
      appendEmailLog,
    });
    account = preCheck.account || account;
    if (preCheck.breached || String(account.status || "") === "Failed") {
      fail(
        403,
        `Account ${account.account_number || account.id} breached risk limits and is now Failed. Trading disabled.`,
        { code: "ACCOUNT_FAILED" },
      );
    }
    if (preCheck.passed || String(account.status || "") === "Passed") {
      fail(
        403,
        `Challenge ${account.account_number || account.id} passed its objectives! Trade on your funded account.`,
        { code: "CHALLENGE_PASSED" },
      );
    }
    if (
      !["Active", "Funded"].includes(String(account.status || "")) ||
      num(account.starting_capital) <= 0 ||
      num(account.balance) <= 0
    ) {
      fail(403, "Purchase a plan first to place trades on the terminal.", {
        code: "NO_ACTIVE_ACCOUNT",
      });
    }
    const symbol = str(b.symbol).trim().toUpperCase();
    const side = str(b.side).toUpperCase() === "SELL" ? "SELL" : "BUY";
    const type = ["MARKET", "LIMIT", "SL"].includes(str(b.type).toUpperCase())
      ? str(b.type).toUpperCase()
      : "MARKET";
    const product = str(b.product).toUpperCase() === "NRML" ? "NRML" : "MIS";
    const stoploss =
      b.stoploss != null && Number(b.stoploss) > 0
        ? +Number(b.stoploss).toFixed(2)
        : null;
    const target =
      b.target != null && Number(b.target) > 0
        ? +Number(b.target).toFixed(2)
        : null;
    const expiry_label = str(b.expiry_label).trim().slice(0, 32);
    const qty = Math.max(1, int(b.qty));
    const note = str(b.note).trim().slice(0, 500);
    if (!symbol) fail(400, "Instrument symbol is required");
    const { getQuotes, resolveInstrument } = await import("./market-data");
    const inst = resolveInstrument(symbol);

    const er = await getEvalRiskSettings();
    const isClassic = isClassicProduct(account);
    const isClassicPoints = resolveClassicTargetPoints(account) > 0;
    const maxTrades = resolveAccountMaxTradesPerDay(account, er);
    const todayIst = getIstDateKey(now());
    const [allUserOrders, allUserPositions, allUserTrades] = await Promise.all([
      db.all("virtual_orders"),
      db.all("virtual_positions"),
      db.all("virtual_trades"),
    ]);
    const acctOrders = allUserOrders.filter(
      (o) => o.user_id === user.id && o.account_id === account.id,
    );
    const acctOpenPositions = allUserPositions.filter(
      (pos) =>
        pos.user_id === user.id &&
        pos.account_id === account.id &&
        Number(pos.qty || 0) !== 0,
    );
    const acctTrades = allUserTrades.filter(
      (t) => t.user_id === user.id && t.account_id === account.id,
    );
    const signedQtyPrecheck = side === "BUY" ? qty : -qty;
    const existingForSymbol = acctOpenPositions.find(
      (pos) => pos.symbol === inst.symbol,
    );
    const isClosingOrReducing = Boolean(
      existingForSymbol &&
      Math.sign(existingForSymbol.qty) !== Math.sign(signedQtyPrecheck) &&
      Math.abs(signedQtyPrecheck) <= Math.abs(existingForSymbol.qty),
    );
    if (isClassicPoints) {
      const tradeUsage = countTradesUsedOnDay({
        trades: acctTrades,
        positions: acctOpenPositions,
        orders: acctOrders,
        dayKey: todayIst,
      });
      if (
        !isClosingOrReducing &&
        maxTrades > 0 &&
        tradeUsage.totalUsed >= maxTrades
      ) {
        fail(
          400,
          `Daily trade limit reached (${tradeUsage.totalUsed}/${maxTrades} trades today for this points challenge). You can only close existing open positions today.`,
        );
      }
    } else {
      const todayOrders = acctOrders.filter(
        (o) =>
          String(o.status || "") !== "Cancelled" &&
          getIstDateKey(o.created_at || o.date) === todayIst,
      );
      if (
        !isClosingOrReducing &&
        maxTrades > 0 &&
        todayOrders.length >= maxTrades
      ) {
        fail(
          400,
          `Daily trade limit reached (${todayOrders.length}/${maxTrades} trades today per risk rules).`,
        );
      }
    }
    const cap = num(account.starting_capital);
    const maxLossPct = isClassic
      ? num(account.max_loss_limit, num(er.max_loss_limit, 20))
      : num(account.max_loss_limit, isClassic ? 20 : 6);
    const overallDd = Math.max(0, cap - num(account.balance));
    if (isClassic && cap > 0 && overallDd >= (cap * maxLossPct) / 100) {
      fail(400, `Overall loss limit (${maxLossPct}%) reached on this account.`);
    }
    const dailyLossPct = isClassic
      ? num(account.daily_loss_limit_pct, num(er.daily_loss_limit_pct, 5))
      : num(account.daily_loss_limit_pct, 3);
    const todayRealized = acctTrades
      .filter((t) => getIstDateKey(t.out || t.created_at || t.in) === todayIst)
      .reduce((s, t) => s + num(t.pnl), 0);
    if (
      isClassic &&
      cap > 0 &&
      todayRealized < 0 &&
      Math.abs(todayRealized) >= (cap * dailyLossPct) / 100
    ) {
      fail(400, `Daily loss limit (${dailyLossPct}%) reached for today.`);
    }

    const qRes = await getQuotes([inst.symbol]);
    const liveQuote = qRes.quotes[0];
    if (!liveQuote || !liveQuote.ltp)
      fail(
        503,
        "A verified market price is unavailable for this instrument. Please try again later.",
      );
    const execPrice =
      type === "MARKET"
        ? liveQuote.ltp
        : Math.max(0.05, num(b.limit_price) || liveQuote.ltp);
    const marginFactor =
      inst.kind === "FUTURE" ? (product === "NRML" ? 0.1 : 0.05) : 0.2;
    const marginRequired = +(execPrice * qty * marginFactor).toFixed(2);
    if (
      !isClosingOrReducing &&
      type === "MARKET" &&
      marginRequired > num(account.available_margin)
    ) {
      fail(
        400,
        `Insufficient margin. Required ₹${Math.round(marginRequired).toLocaleString("en-IN")}, available ₹${Math.round(num(account.available_margin)).toLocaleString("en-IN")}.`,
      );
    }
    const orderStatus = type === "MARKET" ? "Executed" : "Pending";
    const orderDoc = {
      id: `ORD-${Date.now().toString().slice(-6)}-${uuid().slice(0, 4).toUpperCase()}`,
      user_id: user.id,
      account_id: account.id,
      symbol: inst.symbol,
      exchange: inst.exchange,
      side,
      qty,
      type,
      product,
      stoploss,
      target,
      expiry_label,
      price: +execPrice.toFixed(2),
      note,
      date: now(),
      status: orderStatus,
      created_at: now(),
    };
    await db.put("virtual_orders", orderDoc);

    let updatedAccount = { ...account };
    if (orderStatus === "Executed") {
      const signedQty = side === "BUY" ? qty : -qty;
      const existing = (await db.all("virtual_positions")).find(
        (pos) =>
          pos.user_id === user.id &&
          pos.account_id === account.id &&
          pos.symbol === inst.symbol &&
          pos.qty !== 0,
      );
      if (!existing) {
        await db.put("virtual_positions", {
          id: uuid(),
          user_id: user.id,
          account_id: account.id,
          symbol: inst.symbol,
          exchange: inst.exchange,
          product,
          stoploss,
          target,
          expiry_label,
          qty: signedQty,
          avg: +execPrice.toFixed(2),
          margin_used: marginRequired,
          note,
          status: "Open",
          created_at: now(),
          updated_at: now(),
        });
        updatedAccount.used_margin = +(
          num(updatedAccount.used_margin) + marginRequired
        ).toFixed(2);
        updatedAccount.available_margin = Math.max(
          0,
          +(
            num(updatedAccount.balance) - num(updatedAccount.used_margin)
          ).toFixed(2),
        );
      } else if (Math.sign(existing.qty) === Math.sign(signedQty)) {
        const totalQty = existing.qty + signedQty;
        const absOld = Math.abs(existing.qty);
        const absAdd = Math.abs(signedQty);
        const newAvg =
          (existing.avg * absOld + execPrice * absAdd) / (absOld + absAdd);
        const addedMargin = +(execPrice * absAdd * marginFactor).toFixed(2);
        await db.put("virtual_positions", {
          ...existing,
          qty: totalQty,
          avg: +newAvg.toFixed(2),
          margin_used: +(num(existing.margin_used) + addedMargin).toFixed(2),
          note: note || existing.note || "",
          updated_at: now(),
        });
        updatedAccount.used_margin = +(
          num(updatedAccount.used_margin) + addedMargin
        ).toFixed(2);
        updatedAccount.available_margin = Math.max(
          0,
          +(
            num(updatedAccount.balance) - num(updatedAccount.used_margin)
          ).toFixed(2),
        );
      } else {
        const closeQty = Math.min(Math.abs(existing.qty), Math.abs(signedQty));
        const isLong = existing.qty > 0;
        const pnl = +(
          (isLong ? execPrice - existing.avg : existing.avg - execPrice) *
          closeQty
        ).toFixed(2);
        const entryNote = str(existing.note).trim();
        const combinedNote =
          entryNote && note && entryNote !== note
            ? `${entryNote} · Exit: ${note}`
            : note || entryNote || "";
        const tradeDoc = {
          id: `TRD-${Date.now().toString().slice(-6)}-${uuid().slice(0, 4).toUpperCase()}`,
          user_id: user.id,
          account_id: account.id,
          symbol: inst.symbol,
          exchange: inst.exchange,
          side: isLong ? "BUY" : "SELL",
          entry: existing.avg,
          exit: +execPrice.toFixed(2),
          qty: closeQty,
          pnl,
          pts: computeTradePoints({
            side: isLong ? "BUY" : "SELL",
            entry: existing.avg,
            exit: +execPrice.toFixed(2),
          }),
          note: combinedNote,
          in: existing.created_at,
          out: now(),
          created_at: now(),
        };
        await db.put("virtual_trades", tradeDoc);
        const remainQty = existing.qty + signedQty;
        const releasedMargin =
          (num(existing.margin_used) * closeQty) /
          Math.max(1, Math.abs(existing.qty));
        if (remainQty === 0) {
          await db.del("virtual_positions", existing.id);
        } else {
          await db.put("virtual_positions", {
            ...existing,
            qty: remainQty,
            avg:
              Math.sign(remainQty) === Math.sign(existing.qty)
                ? existing.avg
                : +execPrice.toFixed(2),
            margin_used: Math.max(
              0,
              +(num(existing.margin_used) - releasedMargin).toFixed(2),
            ),
            note: note || existing.note || "",
            updated_at: now(),
          });
        }
        updatedAccount.balance = +(num(updatedAccount.balance) + pnl).toFixed(
          2,
        );
        updatedAccount.realized_pnl = +(
          num(updatedAccount.realized_pnl) + pnl
        ).toFixed(2);
        updatedAccount.used_margin = Math.max(
          0,
          +(num(updatedAccount.used_margin) - releasedMargin).toFixed(2),
        );
        updatedAccount.available_margin = Math.max(
          0,
          +(updatedAccount.balance - updatedAccount.used_margin).toFixed(2),
        );
      }
      updatedAccount.updated_at = now();
      await db.put("trader_accounts", updatedAccount);
      const postCheck = await evaluateAccountRisk({
        db,
        account: updatedAccount,
        quoteMap: { [inst.symbol]: liveQuote },
        origin: url.origin,
        appendEmailLog,
      });
      if (postCheck.account) updatedAccount = postCheck.account;
    }
    return json({ order: orderDoc, account: updatedAccount });
  }
  if ((p = is("POST", "/me/positions/:id/close"))) {
    const user = await currentUser();
    const b = await body().catch(() => ({}));
    const exitNote = str(b.note).trim().slice(0, 500);
    const pos = await db.get("virtual_positions", p.id);
    if (!pos || pos.user_id !== user.id || pos.qty === 0)
      fail(404, "Open position not found");
    const accounts = await ensureTraderAccounts(user);
    const account =
      accounts.find((a) => a.id === pos.account_id) ||
      (await db.get("trader_accounts", pos.account_id));
    if (!account) {
      fail(403, "Purchase a plan first to manage positions.", {
        code: "NO_ACTIVE_ACCOUNT",
      });
    }
    const { getQuotes } = await import("./market-data");
    const qRes = await getQuotes([pos.symbol]);
    const ltp = qRes.quotes[0]?.ltp;
    if (!ltp)
      fail(
        503,
        "A verified market price is unavailable. Please try again later.",
      );
    const isLong = pos.qty > 0;
    const closeQty = Math.abs(pos.qty);
    const pnl = +((isLong ? ltp - pos.avg : pos.avg - ltp) * closeQty).toFixed(
      2,
    );
    const entryNote = str(pos.note).trim();
    const combinedNote =
      entryNote && exitNote && entryNote !== exitNote
        ? `${entryNote} · Exit: ${exitNote}`
        : exitNote || entryNote || "";
    const orderDoc = {
      id: `ORD-${Date.now().toString().slice(-6)}-${uuid().slice(0, 4).toUpperCase()}`,
      user_id: user.id,
      account_id: account.id,
      symbol: pos.symbol,
      exchange: pos.exchange || "NSE",
      side: isLong ? "SELL" : "BUY",
      qty: closeQty,
      type: "MARKET",
      price: +ltp.toFixed(2),
      note: exitNote || entryNote || "",
      date: now(),
      status: "Executed",
      created_at: now(),
    };
    const tradeDoc = {
      id: `TRD-${Date.now().toString().slice(-6)}-${uuid().slice(0, 4).toUpperCase()}`,
      user_id: user.id,
      account_id: account.id,
      symbol: pos.symbol,
      exchange: pos.exchange || "NSE",
      side: isLong ? "BUY" : "SELL",
      entry: pos.avg,
      exit: +ltp.toFixed(2),
      qty: closeQty,
      pnl,
      pts: computeTradePoints({
        side: isLong ? "BUY" : "SELL",
        entry: pos.avg,
        exit: +ltp.toFixed(2),
      }),
      note: combinedNote,
      in: pos.created_at,
      out: now(),
      created_at: now(),
    };
    await db.put("virtual_orders", orderDoc);
    await db.put("virtual_trades", tradeDoc);
    await db.del("virtual_positions", pos.id);
    const nextBalance = +(num(account.balance) + pnl).toFixed(2);
    const nextUsed = Math.max(
      0,
      +(num(account.used_margin) - num(pos.margin_used)).toFixed(2),
    );
    let updatedAccount = {
      ...account,
      balance: nextBalance,
      realized_pnl: +(num(account.realized_pnl) + pnl).toFixed(2),
      used_margin: nextUsed,
      available_margin: Math.max(0, +(nextBalance - nextUsed).toFixed(2)),
      updated_at: now(),
    };
    await db.put("trader_accounts", updatedAccount);
    const postCheck = await evaluateAccountRisk({
      db,
      account: updatedAccount,
      origin: url.origin,
      appendEmailLog,
    });
    if (postCheck.account) updatedAccount = postCheck.account;
    return json({ trade: tradeDoc, account: updatedAccount });
  }
  if (is("POST", "/me/positions/close-all")) {
    const user = await currentUser();
    const b = await body().catch(() => ({}));
    const accounts = await ensureTraderAccounts(user);
    const account =
      accounts.find((a) => a.id === str(b.account_id)) || accounts[0] || null;
    if (!account)
      fail(403, "Purchase a plan first to manage positions.", {
        code: "NO_ACTIVE_ACCOUNT",
      });
    const openPositions = (await db.all("virtual_positions")).filter(
      (pos) =>
        pos.user_id === user.id &&
        pos.account_id === account.id &&
        pos.qty !== 0,
    );
    if (!openPositions.length) return json({ closed: 0, account });
    const { getQuotes } = await import("./market-data");
    const qRes = await getQuotes(
      Array.from(new Set(openPositions.map((p) => p.symbol))),
    );
    const qMap = Object.fromEntries(
      (qRes.quotes || []).map((q) => [q.symbol, q]),
    );
    if (openPositions.some((pos) => !qMap[pos.symbol]?.ltp))
      fail(
        503,
        "A verified market price is unavailable for one or more positions. Please try again later.",
      );
    let totalPnl = 0;
    let releasedMargin = 0;
    for (const pos of openPositions) {
      const ltp = qMap[pos.symbol].ltp;
      const isLong = pos.qty > 0;
      const closeQty = Math.abs(pos.qty);
      const pnl = +(
        (isLong ? ltp - pos.avg : pos.avg - ltp) * closeQty
      ).toFixed(2);
      totalPnl += pnl;
      releasedMargin += num(pos.margin_used);
      await db.put("virtual_orders", {
        id: `ORD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
        user_id: user.id,
        account_id: account.id,
        symbol: pos.symbol,
        exchange: pos.exchange || "NSE",
        side: isLong ? "SELL" : "BUY",
        qty: closeQty,
        type: "MARKET",
        product: pos.product || "MIS",
        price: +ltp.toFixed(2),
        note: "Square off all",
        date: now(),
        status: "Executed",
        created_at: now(),
      });
      await db.put("virtual_trades", {
        id: `TRD-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
        user_id: user.id,
        account_id: account.id,
        symbol: pos.symbol,
        exchange: pos.exchange || "NSE",
        side: isLong ? "BUY" : "SELL",
        entry: pos.avg,
        exit: +ltp.toFixed(2),
        qty: closeQty,
        pnl,
        note: pos.note || "Square off all",
        in: pos.created_at,
        out: now(),
        created_at: now(),
      });
      await db.del("virtual_positions", pos.id);
    }
    const nextBalance = +(num(account.balance) + totalPnl).toFixed(2);
    const nextUsed = Math.max(
      0,
      +(num(account.used_margin) - releasedMargin).toFixed(2),
    );
    let updatedAccount = {
      ...account,
      balance: nextBalance,
      realized_pnl: +(num(account.realized_pnl) + totalPnl).toFixed(2),
      used_margin: nextUsed,
      available_margin: Math.max(0, +(nextBalance - nextUsed).toFixed(2)),
      updated_at: now(),
    };
    await db.put("trader_accounts", updatedAccount);
    const postCheck = await evaluateAccountRisk({
      db,
      account: updatedAccount,
      quoteMap: qMap,
      origin: url.origin,
      appendEmailLog,
    });
    if (postCheck.account) updatedAccount = postCheck.account;
    return json({
      closed: openPositions.length,
      total_pnl: +totalPnl.toFixed(2),
      account: updatedAccount,
    });
  }
  if ((p = is("POST", "/me/orders/:id/cancel"))) {
    const user = await currentUser();
    const doc = await db.get("virtual_orders", p.id);
    if (!doc || doc.user_id !== user.id) fail(404, "Order not found");
    if (doc.status !== "Pending")
      fail(400, "Only pending orders can be cancelled");
    const updated = { ...doc, status: "Cancelled", updated_at: now() };
    await db.put("virtual_orders", updated);
    return json(updated);
  }
  if ((p = is("PATCH", "/me/trades/:id"))) {
    const user = await currentUser();
    const doc = await db.get("virtual_trades", p.id);
    if (!doc || doc.user_id !== user.id) fail(404, "Trade not found");
    const b = await body();
    const updated = { ...doc, note: str(b.note).trim().slice(0, 500) };
    await db.put("virtual_trades", updated);
    return json(updated);
  }
  if ((p = is("PATCH", "/me/orders/:id"))) {
    const user = await currentUser();
    const doc = await db.get("virtual_orders", p.id);
    if (!doc || doc.user_id !== user.id) fail(404, "Order not found");
    const b = await body();
    const updated = { ...doc, note: str(b.note).trim().slice(0, 500) };
    await db.put("virtual_orders", updated);
    return json(updated);
  }
  if (is("GET", "/me/referrals")) {
    const user = await currentUser();
    const email = str(user.email).toLowerCase();
    const existing = await db.findOne(
      "referrals",
      (x) => str(x.email).toLowerCase() === email,
    );
    if (!existing) return json(null);
    return json({
      id: existing.id,
      code: existing.code,
      name: existing.name,
      referrals_count: existing.referrals_count || 0,
      earnings: existing.earnings || 0,
      created_at: existing.created_at,
    });
  }
  if (is("GET", "/me/notifications")) {
    const user = await currentUser();
    const list = (
      typeof db.findByField === "function"
        ? await db.findByField("user_notifications", "user_id", user.id)
        : (await db.all("user_notifications")).filter(
            (n) => n.user_id === user.id,
          )
    ).sort(byDesc("created_at"));
    return json(list);
  }
  if (is("POST", "/me/notifications/read")) {
    const user = await currentUser();
    const b = await body().catch(() => ({}));
    const list =
      typeof db.findByField === "function"
        ? await db.findByField("user_notifications", "user_id", user.id)
        : (await db.all("user_notifications")).filter(
            (n) => n.user_id === user.id,
          );
    for (const n of list) {
      if (!b.id || n.id === str(b.id)) {
        if (!n.read) await db.put("user_notifications", { ...n, read: true });
      }
    }
    return json({ ok: true });
  }
  if (is("GET", "/me/tickets")) {
    const user = await currentUser();
    const email = str(user.email).toLowerCase();
    const list = (await db.all("support_tickets"))
      .filter(
        (t) =>
          t.user_id === user.id || str(t.user_email).toLowerCase() === email,
      )
      .sort(byDesc("created_at"));
    return json(list);
  }
  if (is("POST", "/me/tickets")) {
    const user = await currentUser();
    const b = await body();
    const subject = str(b.subject).trim().slice(0, 120);
    const message = str(b.message).trim().slice(0, 2000);
    const category = str(b.category).trim().slice(0, 40) || "Account";
    if (subject.length < 4 || message.length < 10) {
      fail(
        400,
        "Please add a subject (min 4 chars) and description (min 10 chars).",
      );
    }
    const ticket = {
      id: `TK-${Date.now().toString().slice(-6)}`,
      user_id: user.id,
      user_email: user.email,
      user_name: user.name || "",
      user_phone: str(b.phone || user.phone)
        .trim()
        .slice(0, 50),
      source: "dashboard",
      category,
      subject,
      message,
      admin_note: "",
      status: "Pending",
      date: now().slice(0, 10),
      created_at: now(),
    };
    await db.put("support_tickets", ticket);
    return json(ticket);
  }
  // Public support ticket generation from Contact page (works for guests & signed-in users)
  if (is("POST", "/tickets")) {
    const b = await body();
    const name = str(b.name || `${str(b.first_name)} ${str(b.last_name)}`)
      .trim()
      .slice(0, 120);
    const email = requireEmail(b.email, "email");
    const phone = str(b.phone).trim().slice(0, 50);
    const category = str(b.category).trim().slice(0, 40) || "General";
    const subject = str(b.subject).trim().slice(0, 120);
    const message = str(b.message).trim().slice(0, 2000);
    if (!name) fail(422, "Your name is required.");
    if (subject.length < 3 || message.length < 5) {
      fail(
        422,
        "Please add a subject (min 3 chars) and message (min 5 chars).",
      );
    }
    const maybeUser = await currentUser().catch(() => null);
    const ticket = {
      id: `TK-${Date.now().toString().slice(-6)}`,
      user_id: maybeUser?.id || null,
      user_email: email,
      user_name: name,
      user_phone: phone,
      city: str(b.city).trim().slice(0, 120),
      challenge_type: str(b.challenge_type).trim().slice(0, 120),
      source: str(b.source || "contact").slice(0, 40),
      category,
      subject,
      message,
      admin_note: "",
      status: "Pending",
      date: now().slice(0, 10),
      created_at: now(),
    };
    await db.put("support_tickets", ticket);
    return json(ticket);
  }
  // AI Support Chat + Human Handoff ("Talk to a person" / "Request a call") -> emails hardikrabari99099@gmail.com
  if (is("POST", "/support-chat/message")) {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip")?.trim() ||
      "local";
    const rateMap =
      globalThis.__indifundedSupportChatRate ||
      (globalThis.__indifundedSupportChatRate = new Map());
    const nowMs = Date.now();
    const recent = (rateMap.get(`msg:${ip}`) || []).filter(
      (ts) => nowMs - ts < 60_000,
    );
    if (recent.length >= 25) {
      fail(429, "Too many chat messages. Please wait a moment and try again.");
    }
    recent.push(nowMs);
    rateMap.set(`msg:${ip}`, recent);

    const b = await body();
    const email = requireEmail(b.email, "email");
    const name = str(b.name).trim().slice(0, 100);
    const message = str(b.message).trim().slice(0, 1500);
    const mode = b.mode === "team" ? "team" : "ai";
    const requestType = b.request_type === "call" ? "call" : "person";
    const pageUrl = str(b.page_url).trim().slice(0, 300);
    const incomingTicketId = str(b.ticket_id).trim().slice(0, 40);
    if (!message) {
      fail(400, "Please type a message first.");
    }

    const rawHistory = Array.isArray(b.history) ? b.history : [];
    const cleanHistory = rawHistory
      .filter((m) => m && typeof m.text === "string" && m.text.trim())
      .slice(-20)
      .map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        text: str(m.text).trim().slice(0, 1500),
        time: str(m.time).trim().slice(0, 24),
      }));

    if (mode === "team") {
      const storedEmailCfg = await db.get("settings", "email_config");
      const notifyTo = (
        str(storedEmailCfg?.support_notify_email) ||
        env("SUPPORT_NOTIFY_EMAIL") ||
        "hardikrabari99099@gmail.com"
      )
        .trim()
        .toLowerCase();
      let ticket = incomingTicketId
        ? await db.get("support_tickets", incomingTicketId)
        : null;
      if (ticket && str(ticket.user_email).toLowerCase() !== email) {
        ticket = null;
      }
      const nextTranscript = [
        ...(Array.isArray(ticket?.chat_transcript)
          ? ticket.chat_transcript
          : cleanHistory),
        {
          role: "user",
          text: message,
          time: new Date().toLocaleTimeString("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ].slice(-40);
      if (ticket) {
        ticket = {
          ...ticket,
          message: `${ticket.message}\n\n[Follow-up]: ${message}`.slice(
            0,
            6000,
          ),
          chat_transcript: nextTranscript,
          updated_at: now(),
        };
      } else {
        const maybeUser = await currentUser().catch(() => null);
        ticket = {
          id: `TK-${Date.now().toString().slice(-6)}`,
          user_id: maybeUser?.id || null,
          user_email: email,
          user_name: name || email.split("@")[0],
          user_phone: str(b.phone).trim().slice(0, 30),
          source:
            requestType === "call" ? "live_chat_call" : "live_chat_person",
          category:
            requestType === "call" ? "Call Request" : "Live Chat Handoff",
          subject:
            requestType === "call"
              ? "Callback requested via Chat with us"
              : "Talk to a person requested via Chat with us",
          message: message,
          chat_transcript: nextTranscript,
          admin_note: "",
          status: "Pending",
          date: now().slice(0, 10),
          created_at: now(),
        };
      }
      await db.put("support_tickets", ticket);

      const { sendSupportHandoffEmail } = await import("./mailer");
      const mailRes = await sendSupportHandoffEmail({
        to: notifyTo,
        customerEmail: email,
        customerName: name || ticket.user_name,
        customerPhone: str(b.phone || ticket.user_phone).trim(),
        requestType: "followup",
        ticketId: ticket.id,
        messages: nextTranscript,
        followUpMessage: message,
        pageUrl,
        config: storedEmailCfg,
        origin: url.origin,
      });
      await appendEmailLog({
        trigger: "support_chat_followup",
        to: notifyTo,
        subject: mailRes.subject || `Follow-up from ${email}`,
        status: mailRes.sent ? "sent" : "failed",
        error: mailRes.reason || "",
        message_id: mailRes.messageId || "",
        accepted: mailRes.accepted || [],
        provider: mailRes.provider || "gmail",
        from: mailRes.from || "",
      });

      return json({
        ok: true,
        mode: "team",
        ticket_id: ticket.id,
      });
    }

    // AI assistant mode using Gemini Interactions API (server-side)
    const { readGeminiApiKey } = await import("./gemini-client");
    if (!readGeminiApiKey()) {
      fail(
        503,
        "AI assistant is temporarily unavailable. Click 'Talk to a person' below to message our support team directly.",
      );
    }

    const ctxCache = globalThis.__indifundedSupportCtxCache;
    let supportContext =
      ctxCache && Date.now() - ctxCache.ts < 60_000 ? ctxCache.value : null;
    if (!supportContext) {
      const [siteDoc, plansList] = await Promise.all([
        db.get("settings", "site").catch(() => null),
        db.all("plans").catch(() => []),
      ]);
      const mergedSettings = mergeSettings(DEFAULT_SETTINGS, siteDoc || {});
      const plans =
        Array.isArray(plansList) && plansList.length > 0
          ? plansList
          : DEFAULT_PLANS;
      const plansSummary = plans
        .slice(0, 12)
        .map((pl) => {
          const size = Number(pl.account_size || 0).toLocaleString("en-IN");
          const fee = Number(pl.challenge_fee ?? pl.fee ?? 0).toLocaleString(
            "en-IN",
          );
          const split =
            pl.profit_share ?? pl.profit_split_pct ?? pl.profit_split ?? 70;
          const maxLoss = pl.max_loss_limit ?? pl.max_dd_pct ?? pl.max_dd ?? 20;
          const target =
            pl.profit_target_points != null
              ? `${pl.profit_target_points} pts`
              : `${pl.profit_target_pct ?? pl.profit_target ?? 8}%`;
          const daysInfo =
            pl.min_trading_days && pl.total_trading_days
              ? `, Min ${pl.min_trading_days} / Total ${pl.total_trading_days} trading days`
              : "";
          return `- ${pl.name || pl.id} (${pl.product_type || pl.type || "classic"}): Account ₹${size}, One-time Fee ₹${fee}, Profit Target ${target}, Max Loss ${maxLoss}%, Profit Split ${split}%${daysInfo}`;
        })
        .join("\n");
      const ruleItems = Array.isArray(mergedSettings?.rules?.items)
        ? mergedSettings.rules.items
        : [];
      const rulesSummary = ruleItems
        .slice(0, 10)
        .map((r) => `- ${str(r.t)}: ${str(r.d)}`)
        .join("\n");
      const faqGroups = Array.isArray(mergedSettings?.faq_groups)
        ? mergedSettings.faq_groups
        : [];
      const faqItems =
        faqGroups.length > 0
          ? faqGroups.flatMap((g) => (Array.isArray(g?.items) ? g.items : []))
          : Array.isArray(mergedSettings?.faqs?.items)
            ? mergedSettings.faqs.items
            : [];
      const faqSummary = faqItems
        .slice(0, 20)
        .map((f) => `Q: ${str(f.q)}\nA: ${str(f.a)}`)
        .join("\n");

      supportContext = {
        brandName: str(mergedSettings?.brand?.name || "IndiFunded"),
        tagline: str(mergedSettings?.brand?.tagline || ""),
        contactEmail: str(
          mergedSettings?.contact?.email || "support@indifunded.com",
        ),
        contactPhone: str(mergedSettings?.contact?.phone || "+91 78019 20564"),
        companyName: str(
          mergedSettings?.contact?.company || "BRVS Education Pvt Ltd",
        ),
        officeAddress: str(
          mergedSettings?.contact?.address || "Surat, Gujarat, India",
        ),
        website: "indifunded.com",
        plansSummary,
        rulesSummary,
        faqSummary,
      };
      globalThis.__indifundedSupportCtxCache = {
        ts: Date.now(),
        value: supportContext,
      };
    }

    const wantsStream =
      b.stream === true ||
      String(request.headers.get("accept") || "").includes("text/event-stream");

    if (wantsStream) {
      const { streamSupportChatReply } = await import("./support-chat");
      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        async start(controller) {
          const sendEvent = (payload) => {
            try {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify(payload)}\n\n`),
              );
            } catch {
              // client closed stream
            }
          };
          try {
            for await (const part of streamSupportChatReply({
              message,
              history: cleanHistory,
              visitorName: name,
              context: supportContext,
            })) {
              sendEvent(part);
            }
          } catch (err) {
            sendEvent({
              type: "error",
              status: typeof err?.status === "number" ? err.status : 502,
              detail:
                err?.message ||
                "AI assistant is temporarily unavailable. Click 'Talk to a person' below to reach our team.",
            });
          } finally {
            try {
              controller.close();
            } catch {
              // already closed
            }
          }
        },
      });
      return new Response(readable, {
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        },
      });
    }

    const { generateSupportChatReply } = await import("./support-chat");
    try {
      const result = await generateSupportChatReply({
        message,
        history: cleanHistory,
        visitorName: name,
        context: supportContext,
      });
      return json({
        ok: true,
        mode: "ai",
        reply: result.reply,
        model: result.model,
      });
    } catch (err) {
      const status = typeof err?.status === "number" ? err.status : 502;
      fail(
        status,
        err?.message ||
          "AI assistant is temporarily unavailable. Click 'Talk to a person' below to reach our team.",
      );
    }
  }
  if (is("POST", "/support-chat/handoff")) {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip")?.trim() ||
      "local";
    const rateMap =
      globalThis.__indifundedSupportChatRate ||
      (globalThis.__indifundedSupportChatRate = new Map());
    const nowMs = Date.now();
    const recent = (rateMap.get(`handoff:${ip}`) || []).filter(
      (ts) => nowMs - ts < 600_000,
    );
    if (recent.length >= 10) {
      fail(
        429,
        "You already sent a support request recently. Our team will get back to you shortly.",
      );
    }
    recent.push(nowMs);
    rateMap.set(`handoff:${ip}`, recent);

    const b = await body();
    const email = requireEmail(b.email, "email");
    const name = str(b.name).trim().slice(0, 100);
    const phone = str(b.phone).trim().slice(0, 30);
    const requestType = b.type === "call" ? "call" : "person";
    const pageUrl = str(b.page_url).trim().slice(0, 300);
    const incomingTicketId = str(b.ticket_id).trim().slice(0, 40);
    const rawMessages = Array.isArray(b.messages) ? b.messages : [];
    const cleanMessages = rawMessages
      .filter((m) => m && typeof m.text === "string" && m.text.trim())
      .slice(-30)
      .map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        text: str(m.text).trim().slice(0, 1500),
        time: str(m.time).trim().slice(0, 24),
      }));

    const storedEmailCfg = await db.get("settings", "email_config");
    const notifyTo = (
      str(storedEmailCfg?.support_notify_email) ||
      env("SUPPORT_NOTIFY_EMAIL") ||
      "hardikrabari99099@gmail.com"
    )
      .trim()
      .toLowerCase();

    const transcriptText =
      cleanMessages.length > 0
        ? cleanMessages
            .map(
              (m) =>
                `${m.role === "assistant" ? "AI" : name || "Visitor"}: ${m.text}`,
            )
            .join("\n")
        : "Visitor clicked Talk to a person immediately.";

    const maybeUser = await currentUser().catch(() => null);
    let existingTicket = incomingTicketId
      ? await db.get("support_tickets", incomingTicketId)
      : null;
    if (
      existingTicket &&
      str(existingTicket.user_email).toLowerCase() !== email
    ) {
      existingTicket = null;
    }

    const ticket = existingTicket
      ? {
          ...existingTicket,
          user_name: name || existingTicket.user_name,
          user_phone: phone || existingTicket.user_phone || "",
          source:
            requestType === "call" ? "live_chat_call" : "live_chat_person",
          category:
            requestType === "call" ? "Call Request" : "Live Chat Handoff",
          subject:
            requestType === "call"
              ? "Callback requested via Chat with us"
              : "Talk to a person requested via Chat with us",
          message: transcriptText.slice(0, 4000),
          chat_transcript: cleanMessages,
          updated_at: now(),
        }
      : {
          id: `TK-${Date.now().toString().slice(-6)}`,
          user_id: maybeUser?.id || null,
          user_email: email,
          user_name: name || email.split("@")[0],
          user_phone: phone,
          source:
            requestType === "call" ? "live_chat_call" : "live_chat_person",
          category:
            requestType === "call" ? "Call Request" : "Live Chat Handoff",
          subject:
            requestType === "call"
              ? "Callback requested via Chat with us"
              : "Talk to a person requested via Chat with us",
          message: transcriptText.slice(0, 4000),
          chat_transcript: cleanMessages,
          admin_note: "",
          status: "Pending",
          date: now().slice(0, 10),
          created_at: now(),
        };

    await db.put("support_tickets", ticket);

    const { sendSupportHandoffEmail } = await import("./mailer");
    const mailRes = await sendSupportHandoffEmail({
      to: notifyTo,
      customerEmail: email,
      customerName: name || ticket.user_name,
      customerPhone: phone,
      requestType,
      ticketId: ticket.id,
      messages: cleanMessages,
      pageUrl,
      config: storedEmailCfg,
      origin: url.origin,
    });

    await appendEmailLog({
      trigger:
        requestType === "call"
          ? "support_call_request"
          : "support_talk_to_person",
      to: notifyTo,
      subject: mailRes.subject || ticket.subject,
      status: mailRes.sent ? "sent" : "failed",
      error: mailRes.reason || "",
      message_id: mailRes.messageId || "",
      accepted: mailRes.accepted || [],
      provider: mailRes.provider || "gmail",
      from: mailRes.from || "",
    });

    const replyMessage =
      requestType === "call"
        ? "I've passed this to our support team. A person will reply here and follow up with you by email, usually within one business day. You asked for a call, so someone from the team will get in touch to arrange it."
        : "I've passed this to our support team. A person will reply here and follow up with you by email, usually within one business day.";

    return json({
      ok: true,
      ticket_id: ticket.id,
      request_type: requestType,
      reply_message: replyMessage,
    });
  }
  if (is("GET", "/admin/tickets")) {
    await currentAdmin();
    return json((await db.all("support_tickets")).sort(byDesc("created_at")));
  }
  if ((p = is("PATCH", "/admin/tickets/:id"))) {
    await currentAdmin();
    const old = await db.get("support_tickets", p.id);
    if (!old) fail(404, "Ticket not found");
    const b = await body();
    const allowed = ["Pending", "In Review", "Resolved", "Closed"];
    const nextStatus = b.status != null ? str(b.status) : old.status;
    if (!allowed.includes(nextStatus)) fail(400, "Invalid ticket status");
    const updated = {
      ...old,
      status: nextStatus,
      admin_note:
        b.admin_note != null
          ? str(b.admin_note).trim().slice(0, 1000)
          : old.admin_note || "",
      updated_at: now(),
    };
    await db.put("support_tickets", updated);
    return json(updated);
  }
  if ((p = is("DELETE", "/admin/tickets/:id"))) {
    await currentAdmin();
    await db.del("support_tickets", p.id);
    return json({ ok: true });
  }
  if (is("GET", "/me/payouts")) {
    const user = await currentUser();
    const payouts = await myPayouts(user.email.toLowerCase());
    const accounts = await ensureTraderAccounts(user);
    const hasFunded = accounts.some(
      (a) => a.status === "Funded" || a.account_type === "Funded",
    );
    const allTrades = hasFunded
      ? typeof db.findByField === "function"
        ? await db.findByField("virtual_trades", "user_id", user.id)
        : await db.all("virtual_trades")
      : [];
    const er = hasFunded ? await getEvalRiskSettings() : null;
    let eligibleTotal = 0;
    const perAccount = [];
    for (const a of accounts) {
      if (a.status === "Funded" || a.account_type === "Funded") {
        const acctTrades = allTrades.filter((t) => t.account_id === a.id);
        const snap = computeAccountRiskSnapshot({
          account: a,
          trades: acctTrades,
          evaluationRisk: er,
        });
        eligibleTotal += snap.withdrawable_profit;
        perAccount.push({
          account_id: a.id,
          account_number: a.account_number,
          plan_name: a.plan_name,
          product_type: snap.product_type,
          payout_cycle: snap.payout_cycle,
          profit_split: snap.profit_split,
          buffer_amount: snap.buffer_amount,
          buffer_satisfied: snap.buffer_satisfied,
          withdrawable_profit: snap.withdrawable_profit,
          payout_eligible: snap.payout_eligible,
        });
      }
    }
    return json({
      eligible: +eligibleTotal.toFixed(2),
      pending_amount: payouts
        .filter((x) => ["pending", "approved"].includes(x.status))
        .reduce((s, x) => s + num(x.amount), 0),
      total_paid: payouts
        .filter((x) => x.status === "paid")
        .reduce((s, x) => s + num(x.amount), 0),
      history: payouts,
      accounts: perAccount,
    });
  }
  // ----- AI performance insights from the trader's own history -----
  if (is("GET", "/me/insights")) {
    const user = await currentUser();
    return json(
      (await db.all("insights"))
        .filter((x) => x.user_id === user.id)
        .sort(byDesc("created_at"))
        .slice(0, 20),
    );
  }
  if (is("POST", "/me/insights")) {
    const user = await currentUser();
    const b = await body();
    const { generateTradeInsights, InsightsError, MAX_HISTORY_CHARS } =
      await import("./insights");
    const history = str(b.history).trim();
    const notes = str(b.notes).slice(0, 1000);
    if (history.length < 20)
      fail(400, "Please paste or upload your trading history first.");
    if (history.length > MAX_HISTORY_CHARS)
      fail(
        400,
        `Trading history is too long. Keep it under ${MAX_HISTORY_CHARS.toLocaleString("en-IN")} characters.`,
      );
    const recent = await myOrders(user.email.toLowerCase());
    const plan = recent[0]?.plan_id
      ? await db.get("plans", str(recent[0].plan_id))
      : null;
    let result;
    try {
      result = await generateTradeInsights({ history, notes, rules: plan });
    } catch (e) {
      if (e instanceof InsightsError) fail(e.status, e.message);
      throw e;
    }
    const doc = {
      id: uuid(),
      user_id: user.id,
      plan_name: plan?.name || null,
      history_chars: history.length,
      notes,
      ...result,
      created_at: now(),
    };
    await db.put("insights", doc);
    return json(doc);
  }
  if ((p = is("DELETE", "/me/insights/:id"))) {
    const user = await currentUser();
    const doc = await db.get("insights", p.id);
    if (!doc || doc.user_id !== user.id) fail(404, "Not found");
    await db.del("insights", p.id);
    return json({ ok: true });
  }
  // ----- Manual Trading Journal (CRUD + chart screenshot uploads) -----
  const normalizeJournalTags = (raw) => {
    const arr = Array.isArray(raw)
      ? raw
      : typeof raw === "string"
        ? raw.split(",")
        : [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const clean = str(item).trim().replace(/\s+/g, " ").slice(0, 32);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= 12) break;
    }
    return out;
  };
  const saveJournalScreenshot = async (dataUrl, filename, userId) => {
    const m = str(dataUrl).match(
      /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i,
    );
    if (!m)
      fail(
        400,
        "Unsupported screenshot format. Upload a PNG, JPEG, or WebP image.",
      );
    const rawMime = m[1].toLowerCase();
    const contentType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const base64Data = m[2];
    if (base64Data.length > 5.6 * 1024 * 1024) {
      fail(413, "Screenshot is too large. Keep chart images under 4 MB.");
    }
    const ext =
      contentType === "image/png"
        ? "png"
        : contentType === "image/webp"
          ? "webp"
          : "jpg";
    const id = `jrnlimg_${uuid().replace(/-/g, "").slice(0, 14)}`;
    const asset = {
      id,
      ext,
      filename: str(filename).slice(0, 120) || `${id}.${ext}`,
      content_type: contentType,
      data_base64: base64Data,
      size: Math.floor((base64Data.length * 3) / 4),
      user_id: userId,
      kind: "journal_screenshot",
      created_at: now(),
    };
    await db.put("media_assets", asset);
    return {
      id,
      url: `/api/media/${id}.${ext}`,
      content_type: contentType,
      size: asset.size,
    };
  };
  const extractJournalMediaId = (screenshotUrl) => {
    const m = str(screenshotUrl).match(
      /^\/api\/media\/(jrnlimg_[a-zA-Z0-9_-]+)\.(?:png|jpg|jpeg|webp)$/i,
    );
    return m ? m[1] : "";
  };
  const cleanupJournalAssetIfUnused = async (
    assetId,
    userId,
    skipEntryId = "",
  ) => {
    if (!assetId) return;
    const asset = await db.get("media_assets", assetId);
    if (
      !asset ||
      asset.kind !== "journal_screenshot" ||
      asset.user_id !== userId
    )
      return;
    const stillUsed = (await db.all("journal_entries")).some(
      (e) =>
        e.user_id === userId &&
        e.id !== skipEntryId &&
        (e.screenshot_asset_id === assetId ||
          extractJournalMediaId(e.screenshot_url) === assetId),
    );
    if (!stillUsed) await db.del("media_assets", assetId);
  };
  const normalizeJournalFields = async (b, userId, prev = null) => {
    const symbol = (b.symbol !== undefined ? str(b.symbol) : str(prev?.symbol))
      .trim()
      .toUpperCase()
      .slice(0, 48);
    if (!symbol) fail(422, "Instrument symbol is required.");
    const rawSide = (
      b.side !== undefined ? str(b.side) : str(prev?.side || "BUY")
    )
      .trim()
      .toUpperCase();
    if (rawSide !== "BUY" && rawSide !== "SELL") {
      fail(422, "Trade side must be BUY or SELL.");
    }
    const rawEntry =
      b.entry_price !== undefined ? b.entry_price : prev?.entry_price;
    const entryPrice = num(rawEntry, NaN);
    if (!Number.isFinite(entryPrice) || entryPrice < 0) {
      fail(422, "Valid entry price is required.");
    }
    const rawExitVal =
      b.exit_price !== undefined ? b.exit_price : prev?.exit_price;
    const hasExit =
      rawExitVal !== null && rawExitVal !== undefined && rawExitVal !== "";
    const exitPrice = hasExit ? num(rawExitVal, NaN) : null;
    if (hasExit && (!Number.isFinite(exitPrice) || exitPrice < 0)) {
      fail(422, "Exit price must be a valid non-negative number.");
    }
    const rawQty = b.qty !== undefined ? b.qty : (prev?.qty ?? 1);
    const qty = num(rawQty, NaN);
    if (!Number.isFinite(qty) || qty < 0 || qty > 1_000_000) {
      fail(422, "Quantity must be between 0 and 1,000,000.");
    }
    let pnlVal;
    if (b.pnl !== undefined && b.pnl !== null && b.pnl !== "") {
      pnlVal = num(b.pnl, NaN);
      if (!Number.isFinite(pnlVal)) fail(422, "P&L must be a valid number.");
    } else if (
      prev &&
      b.entry_price === undefined &&
      b.exit_price === undefined &&
      b.qty === undefined &&
      b.side === undefined
    ) {
      pnlVal = num(prev.pnl, 0);
    } else if (exitPrice !== null && qty > 0) {
      pnlVal = +(
        (rawSide === "BUY" ? exitPrice - entryPrice : entryPrice - exitPrice) *
        qty
      ).toFixed(2);
    } else {
      pnlVal = num(prev?.pnl, 0);
    }
    const rawDate = (
      b.trade_date !== undefined
        ? str(b.trade_date)
        : str(prev?.trade_date || now().slice(0, 10))
    )
      .trim()
      .slice(0, 32);
    const tradeDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
      ? rawDate
      : now().slice(0, 10);
    const timeframe = (
      b.timeframe !== undefined ? str(b.timeframe) : str(prev?.timeframe || "")
    )
      .trim()
      .slice(0, 24);
    const setup = (
      b.setup !== undefined ? str(b.setup) : str(prev?.setup || "")
    )
      .trim()
      .slice(0, 80);
    const emotions = (
      b.emotions !== undefined ? str(b.emotions) : str(prev?.emotions || "")
    )
      .trim()
      .slice(0, 40);
    const notes = (
      b.notes !== undefined ? str(b.notes) : str(prev?.notes || "")
    )
      .trim()
      .slice(0, 5000);
    const rawRating =
      b.rating !== undefined ? int(b.rating, 0) : int(prev?.rating, 0);
    const rating = rawRating >= 1 && rawRating <= 5 ? rawRating : 0;
    const accountId = (
      b.account_id !== undefined
        ? str(b.account_id)
        : str(prev?.account_id || "")
    )
      .trim()
      .slice(0, 80);
    const accountLabel = (
      b.account_label !== undefined
        ? str(b.account_label)
        : str(prev?.account_label || "")
    )
      .trim()
      .slice(0, 100);
    const strategyTags =
      b.strategy_tags !== undefined
        ? normalizeJournalTags(b.strategy_tags)
        : normalizeJournalTags(prev?.strategy_tags || []);

    let screenshotUrl = prev?.screenshot_url || "";
    let screenshotAssetId = prev?.screenshot_asset_id || "";
    if (b.screenshot_url !== undefined) {
      const candidate = str(b.screenshot_url).trim();
      if (!candidate) {
        screenshotUrl = "";
        screenshotAssetId = "";
      } else if (candidate.startsWith("data:image/")) {
        const saved = await saveJournalScreenshot(
          candidate,
          b.screenshot_filename || `${symbol}.png`,
          userId,
        );
        screenshotUrl = saved.url;
        screenshotAssetId = saved.id;
      } else if (
        /^\/api\/media\/[a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp)$/i.test(
          candidate,
        ) ||
        /^https?:\/\/\S+$/i.test(candidate)
      ) {
        if (candidate.length > 500) fail(422, "Screenshot URL is too long.");
        screenshotUrl = candidate;
        screenshotAssetId = extractJournalMediaId(candidate);
      } else {
        fail(
          422,
          "Screenshot must be an uploaded chart image or valid HTTP(S) URL.",
        );
      }
    }

    return {
      symbol,
      side: rawSide,
      entry_price: +entryPrice.toFixed(2),
      exit_price: exitPrice !== null ? +exitPrice.toFixed(2) : null,
      qty: +qty.toFixed(4),
      pnl: +pnlVal.toFixed(2),
      trade_date: tradeDate,
      timeframe,
      setup,
      emotions,
      rating,
      account_id: accountId,
      account_label: accountLabel,
      notes,
      strategy_tags: strategyTags,
      screenshot_url: screenshotUrl,
      screenshot_asset_id: screenshotAssetId,
    };
  };

  if (is("GET", "/me/journal")) {
    const user = await currentUser();
    const list = (
      typeof db.findByField === "function"
        ? await db.findByField("journal_entries", "user_id", user.id)
        : (await db.all("journal_entries")).filter(
            (entry) => entry.user_id === user.id,
          )
    ).sort(
      (a, b) =>
        str(b.trade_date).localeCompare(str(a.trade_date)) ||
        str(b.created_at).localeCompare(str(a.created_at)),
    );
    return json(list);
  }
  if (is("POST", "/me/journal/screenshot")) {
    const user = await currentUser();
    const b = await body();
    const saved = await saveJournalScreenshot(b.data_url, b.filename, user.id);
    return json(saved);
  }
  if (is("POST", "/me/journal")) {
    const user = await currentUser();
    const b = await body();
    const fields = await normalizeJournalFields(b, user.id, null);
    const ts = now();
    const doc = {
      id: `jrnl_${uuid().replace(/-/g, "").slice(0, 14)}`,
      user_id: user.id,
      ...fields,
      created_at: ts,
      updated_at: ts,
    };
    await db.put("journal_entries", doc);
    return json(doc);
  }
  if (
    (p = is("PUT", "/me/journal/:id")) ||
    (p = is("PATCH", "/me/journal/:id"))
  ) {
    const user = await currentUser();
    const old = await db.get("journal_entries", p.id);
    if (!old || old.user_id !== user.id) fail(404, "Journal entry not found");
    const b = await body();
    const fields = await normalizeJournalFields(b, user.id, old);
    const updated = {
      ...old,
      ...fields,
      id: old.id,
      user_id: old.user_id,
      created_at: old.created_at,
      updated_at: now(),
    };
    await db.put("journal_entries", updated);
    const oldAssetId =
      old.screenshot_asset_id || extractJournalMediaId(old.screenshot_url);
    if (oldAssetId && oldAssetId !== updated.screenshot_asset_id) {
      await cleanupJournalAssetIfUnused(oldAssetId, user.id, updated.id);
    }
    return json(updated);
  }
  if ((p = is("DELETE", "/me/journal/:id"))) {
    const user = await currentUser();
    const old = await db.get("journal_entries", p.id);
    if (!old || old.user_id !== user.id) fail(404, "Journal entry not found");
    await db.del("journal_entries", p.id);
    const oldAssetId =
      old.screenshot_asset_id || extractJournalMediaId(old.screenshot_url);
    if (oldAssetId) {
      await cleanupJournalAssetIfUnused(oldAssetId, user.id, old.id);
    }
    return json({ ok: true, id: p.id });
  }
  if (is("GET", "/me/certificates")) {
    const user = await currentUser();
    const email = user.email.toLowerCase();
    return json(
      (await db.all("certificates")).filter(
        (c) => str(c.trader_email).toLowerCase() === email && c.visible,
      ),
    );
  }
  if (is("GET", "/me/billing")) {
    const user = await currentUser();
    const email = user.email.toLowerCase();
    const orders = await myOrders(email);
    const league = (await db.all("league_registrations")).filter(
      (r) => str(r.email).toLowerCase() === email,
    );
    const items = [
      ...orders.map((o) => ({
        id: o.id,
        kind: "challenge",
        product: o.plan_name || "Challenge",
        amount: o.amount || 0,
        status: o.status || "pending_payment",
        created_at: o.created_at || "",
      })),
      ...league.map((r) => ({
        id: r.id,
        kind: "league",
        product:
          "Trader League" + (r.is_existing_trader ? " (existing)" : " (new)"),
        amount: r.amount || 0,
        status: r.status || "pending_payment",
        created_at: r.created_at || "",
      })),
    ].sort(byDesc("created_at"));
    return json(items);
  }
  if (is("PUT", "/me/profile")) {
    const user = await currentUser();
    const b = await body();
    const updates = {};
    if (typeof b.name === "string" && b.name.trim())
      updates.name = b.name.trim();
    if (typeof b.phone === "string") updates.phone = b.phone.trim();
    if (!Object.keys(updates).length) fail(400, "Nothing to update");
    const { role, ...profile } = user;
    const next = { ...profile, ...updates };
    await db.put("users", next);
    return json({ ...next, role });
  }
  if (is("POST", "/me/password")) {
    const user = await currentUser();
    if (user.role === "admin")
      fail(400, "Admin password cannot be changed from trader settings");
    const b = await body();
    const newPassword = str(b.password);
    if (newPassword.length < 6)
      fail(400, "Password must be at least 6 characters");
    if (sbAuth) {
      try {
        const { error } = await sbAuth.auth.admin.updateUserById(user.id, {
          password: newPassword,
        });
        if (error && !/not found/i.test(error.message || "")) {
          fail(400, error.message);
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
        fail(502, "Unable to update password right now. Please try again.");
      }
    }
    await db.put("local_credentials", {
      id: user.id,
      email: str(user.email).toLowerCase(),
      password_hash: hashLocalPassword(newPassword),
      created_at: user.created_at || now(),
      updated_at: now(),
    });
    const { role, ...profile } = user;
    const updatedUser = {
      ...profile,
      login_password: newPassword,
      auth_provider: profile.auth_provider || "email",
      updated_at: now(),
    };
    await db.put("users", updatedUser);
    return json({ ok: true });
  }
  if (is("PUT", "/me/kyc")) {
    const user = await currentUser();
    const b = await body();
    const kyc = {
      full_name: str(b.full_name).trim(),
      aadhaar: str(b.aadhaar).trim(),
      pan: str(b.pan).trim().toUpperCase(),
      upi_id: str(b.upi_id).trim(),
      bank_account_number: str(b.bank_account_number).trim(),
      ifsc: str(b.ifsc).trim().toUpperCase(),
      submitted_at: now(),
      status: "submitted",
    };
    if (!kyc.full_name || !kyc.pan) fail(400, "Full name and PAN are required");
    const { role, ...profile } = user;
    await db.put("users", { ...profile, kyc });
    return json(kyc);
  }

  // ===== Admin users, accounts, KYC & fund management =====
  if (is("GET", "/admin/users")) {
    await currentAdmin();
    let adminIds = new Set();
    if (sb) {
      const { data: admins } = await sb
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin");
      adminIds = new Set((admins || []).map((a) => a.user_id));
    }
    const [users, allAccounts, allTx, allOrders] = await Promise.all([
      db.all("users"),
      db.all("trader_accounts"),
      db.all("fund_transactions"),
      db.all("orders"),
    ]);
    const er = await getEvalRiskSettings();
    const enriched = users
      .filter((u) => !adminIds.has(u.id))
      .sort(byDesc("created_at"))
      .map((u) => {
        const email = str(u.email).toLowerCase();
        const accts = allAccounts
          .filter(
            (a) =>
              a.user_id === u.id || str(a.user_email).toLowerCase() === email,
          )
          .map((a) => mergeAccountWithRules(a, er));
        const tx = allTx.filter(
          (t) =>
            t.user_id === u.id || str(t.user_email).toLowerCase() === email,
        );
        const userOrders = allOrders.filter(
          (o) => str(o.customer_email).toLowerCase() === email,
        );
        const authProvider =
          u.auth_provider || (u.firebase_uid ? "google" : "email");
        return {
          ...u,
          username: u.email || "",
          login_password: u.login_password || "",
          auth_provider: authProvider,
          accounts: accts,
          orders_count: userOrders.length,
          completed_orders_count: userOrders.filter(
            (o) => o.status === "completed",
          ).length,
          total_balance: accts.reduce((s, a) => s + num(a.balance), 0),
          total_capital: accts.reduce((s, a) => s + num(a.starting_capital), 0),
          total_realized_pnl: accts.reduce(
            (s, a) => s + num(a.realized_pnl),
            0,
          ),
          funded_accounts_count: accts.filter((a) => a.status === "Funded")
            .length,
          transactions_count: tx.length,
        };
      });
    return json(enriched);
  }
  if (is("GET", "/admin/accounts")) {
    await currentAdmin();
    const [users, accounts, positions] = await Promise.all([
      db.all("users"),
      db.all("trader_accounts"),
      db.all("virtual_positions"),
    ]);
    const er = await getEvalRiskSettings();
    const byId = new Map(users.map((u) => [u.id, u]));
    const byEmail = new Map(users.map((u) => [str(u.email).toLowerCase(), u]));
    const enriched = accounts.sort(byDesc("updated_at")).map((a) => {
      const owner =
        byId.get(a.user_id) || byEmail.get(str(a.user_email).toLowerCase());
      const openPosCount = positions.filter(
        (pos) => pos.account_id === a.id && pos.qty !== 0,
      ).length;
      return {
        ...mergeAccountWithRules(a, er),
        user_name: owner?.name || "",
        user_phone: owner?.phone || "",
        kyc_status:
          owner?.kyc?.status ||
          (owner?.kyc?.submitted_at ? "submitted" : "pending"),
        open_positions_count: openPosCount,
      };
    });
    return json(enriched);
  }
  if ((p = is("GET", "/admin/users/:id/ledger"))) {
    await currentAdmin();
    const trader = await db.get("users", p.id);
    if (!trader) fail(404, "Trader not found");
    const email = str(trader.email).toLowerCase();
    const er = await getEvalRiskSettings();
    const [allAccts, allTx, allOrders, allVOrders, allVPos, allVTrades] =
      await Promise.all([
        db.all("trader_accounts"),
        db.all("fund_transactions"),
        db.all("orders"),
        db.all("virtual_orders"),
        db.all("virtual_positions"),
        db.all("virtual_trades"),
      ]);
    const accounts = allAccts
      .filter(
        (a) =>
          a.user_id === trader.id || str(a.user_email).toLowerCase() === email,
      )
      .map((a) => mergeAccountWithRules(a, er))
      .sort(byDesc("created_at"));
    const acctIds = new Set(accounts.map((a) => a.id));
    const transactions = allTx
      .filter(
        (t) =>
          t.user_id === trader.id || str(t.user_email).toLowerCase() === email,
      )
      .sort(byDesc("created_at"));
    const orders = allOrders
      .filter((o) => str(o.customer_email).toLowerCase() === email)
      .sort(byDesc("created_at"));
    const virtual_orders = allVOrders
      .filter((o) => o.user_id === trader.id || acctIds.has(o.account_id))
      .sort(byDesc("created_at"))
      .slice(0, 60);
    const virtual_positions = allVPos.filter(
      (pos) =>
        (pos.user_id === trader.id || acctIds.has(pos.account_id)) &&
        pos.qty !== 0,
    );
    const virtual_trades = allVTrades
      .filter((t) => t.user_id === trader.id || acctIds.has(t.account_id))
      .sort(byDesc("created_at"))
      .slice(0, 60);
    return json({
      user: trader,
      accounts,
      transactions,
      orders,
      virtual_orders,
      virtual_positions,
      virtual_trades,
    });
  }
  if ((p = is("PATCH", "/admin/users/:id/kyc"))) {
    await currentAdmin();
    const trader = await db.get("users", p.id);
    if (!trader) fail(404, "Trader not found");
    const b = await body();
    const status = str(b.status).toLowerCase();
    if (!["verified", "submitted", "rejected", "pending"].includes(status)) {
      fail(400, "Invalid KYC status");
    }
    const nextKyc = {
      ...(trader.kyc || {}),
      status,
      admin_note:
        b.admin_note != null
          ? str(b.admin_note).trim()
          : trader.kyc?.admin_note || "",
      reviewed_at: now(),
    };
    const updatedUser = { ...trader, kyc: nextKyc };
    await db.put("users", updatedUser);
    await db.put("user_notifications", {
      id: `nt-${uuid().slice(0, 8)}`,
      user_id: trader.id,
      type: "kyc",
      title: `KYC ${status === "verified" ? "Verified" : status === "rejected" ? "Rejected" : "Updated"}`,
      body: nextKyc.admin_note
        ? `Your KYC status is now ${status}. Note: ${nextKyc.admin_note}`
        : `Your KYC verification status has been updated to ${status}.`,
      time: now().slice(0, 10),
      read: false,
      created_at: now(),
    });
    return json({ user: updatedUser, kyc: nextKyc });
  }
  if ((p = is("POST", "/admin/users/:id/funds"))) {
    const admin = await currentAdmin();
    const trader = await db.get("users", p.id);
    if (!trader) fail(404, "Trader not found");
    const b = await body();
    const amount = num(b.amount);
    const kind = str(b.type).toLowerCase() === "debit" ? "debit" : "credit";
    const note =
      str(b.note).trim() ||
      (kind === "credit" ? "Admin fund credit" : "Admin balance adjustment");
    if (!amount || amount <= 0) fail(400, "Amount must be greater than 0");
    const email = str(trader.email).toLowerCase();
    const userAccts = (await db.all("trader_accounts"))
      .filter(
        (a) =>
          a.user_id === trader.id || str(a.user_email).toLowerCase() === email,
      )
      .sort(byDesc("created_at"));
    let target = b.account_id
      ? userAccts.find((a) => a.id === str(b.account_id))
      : userAccts[0];
    if (!target) {
      const er = await getEvalRiskSettings();
      target = mergeAccountWithRules(
        {
          id: `acct-${uuid().slice(0, 8)}`,
          account_number: `IF-WL-${trader.id.slice(0, 4).toUpperCase()}`,
          user_id: trader.id,
          user_email: email,
          plan_name: "Funded Wallet",
          account_type: "Funded",
          starting_capital: 0,
          balance: 0,
          available_margin: 0,
          used_margin: 0,
          realized_pnl: 0,
          profit_split: int(er.profit_split, 70),
          max_loss_limit: num(er.max_loss_limit, 20),
          daily_loss_limit_pct: num(er.daily_loss_limit_pct, 5),
          trades_per_day: int(er.trades_per_day, 5),
          status: "Funded",
          note: "Created via admin fund credit",
          created_at: now(),
          updated_at: now(),
        },
        er,
      );
    }
    const delta = kind === "credit" ? amount : -amount;
    const nextBalance = Math.max(0, +(num(target.balance) + delta).toFixed(2));
    const nextAvail = Math.max(
      0,
      +(nextBalance - num(target.used_margin)).toFixed(2),
    );
    const nextCap =
      kind === "credit"
        ? +(num(target.starting_capital) + amount).toFixed(2)
        : Math.max(0, +(num(target.starting_capital) - amount).toFixed(2));
    const updated = {
      ...target,
      starting_capital: nextCap,
      balance: nextBalance,
      available_margin: nextAvail,
      updated_at: now(),
    };
    await db.put("trader_accounts", updated);
    const tx = {
      id: uuid(),
      user_id: trader.id,
      user_email: email,
      account_id: updated.id,
      account_number: updated.account_number,
      kind,
      amount,
      balance_after: nextBalance,
      note,
      admin_email: admin.email,
      created_at: now(),
    };
    await db.put("fund_transactions", tx);
    await db.put("user_notifications", {
      id: `nt-${uuid().slice(0, 8)}`,
      user_id: trader.id,
      type: kind === "credit" ? "payout" : "risk",
      title: kind === "credit" ? "Funds Credited" : "Balance Adjusted",
      body: `₹${amount.toLocaleString("en-IN")} ${kind === "credit" ? "credited to" : "debited from"} ${updated.account_number}. ${note}`,
      time: now().slice(0, 10),
      read: false,
      created_at: now(),
    });
    return json({ account: updated, transaction: tx });
  }
  if ((p = is("POST", "/admin/users/:id/password"))) {
    await currentAdmin();
    const trader = await db.get("users", p.id);
    if (!trader) fail(404, "Trader not found");
    const b = await body();
    const newPassword = str(b.password);
    if (newPassword.length < 6)
      fail(400, "Password must be at least 6 characters");
    if (sbAuth) {
      try {
        const { error } = await sbAuth.auth.admin.updateUserById(trader.id, {
          password: newPassword,
        });
        if (error && !/not found/i.test(error.message || "")) {
          fail(400, error.message);
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
        fail(502, "Unable to update trader password right now.");
      }
    }
    await db.put("local_credentials", {
      id: trader.id,
      email: str(trader.email).toLowerCase(),
      password_hash: hashLocalPassword(newPassword),
      created_at: trader.created_at || now(),
      updated_at: now(),
    });
    const updatedUser = {
      ...trader,
      login_password: newPassword,
      updated_at: now(),
    };
    await db.put("users", updatedUser);
    return json({ ok: true, user: updatedUser });
  }

  const createChallengeAccountForTrader = async ({
    trader,
    b = {},
    admin,
    order = null,
  }) => {
    const er = await getEvalRiskSettings();
    const fpCfg = await getFundingProductsConfig();
    const allPlans = await db.all("plans");
    const selectedPlan = b.plan_id
      ? allPlans.find((pl) => pl.id === str(b.plan_id))
      : null;

    const reqProductType = str(
      b.product_type || order?.product_type || PRODUCT_TYPES.CLASSIC,
    ).trim();
    const pType = [
      PRODUCT_TYPES.INSTANT,
      PRODUCT_TYPES.ONE_STEP,
      PRODUCT_TYPES.TWO_STEP,
    ].includes(reqProductType)
      ? reqProductType
      : PRODUCT_TYPES.CLASSIC;

    const email = str(trader.email).toLowerCase();
    const tsNow = now();
    const istDay = getIstDateKey(tsNow);
    const note =
      str(b.note).trim() ||
      (order
        ? `Assigned from Order ${String(order.id).slice(0, 8)} by ${admin.email}`
        : `Assigned by ${admin.email}`);

    let account;
    if (pType === PRODUCT_TYPES.INSTANT) {
      const ddMode =
        str(
          b.drawdown_mode || order?.drawdown_mode || "intraday",
        ).toLowerCase() === "eod"
          ? "eod"
          : "intraday";
      const cycle =
        str(
          b.payout_cycle || order?.payout_cycle || "biweekly",
        ).toLowerCase() === "monthly"
          ? "monthly"
          : "biweekly";
      const cap =
        num(b.starting_capital) ||
        num(b.account_size) ||
        num(order?.plan_account_size) ||
        100000;
      const resolved = resolveFundingProductSelection(fpCfg, {
        product_type: PRODUCT_TYPES.INSTANT,
        account_size: cap,
        drawdown_mode: ddMode,
        payout_cycle: cycle,
      });
      const r = resolved.ok ? resolved.rules : fpCfg.instant_funding;
      const trailingPct = Math.min(
        50,
        Math.max(
          1,
          num(
            b.trailing_drawdown_pct ?? b.max_loss_limit,
            num(r.trailing_drawdown_pct, 5),
          ),
        ),
      );
      const dailyPct = Math.min(
        25,
        Math.max(
          0.5,
          num(b.daily_loss_limit_pct, num(r.daily_loss_limit_pct, 3)),
        ),
      );
      const split = Math.min(
        95,
        Math.max(
          50,
          int(
            b.profit_split,
            int(r.profit_split, cycle === "monthly" ? 90 : 80),
          ),
        ),
      );
      const bufferPct = num(b.buffer_pct, num(r.buffer_pct, 3));
      const planName =
        str(b.plan_name).trim() ||
        (resolved.ok
          ? resolved.plan_name
          : `Instant Funding ₹${cap.toLocaleString("en-IN")} (${ddMode.toUpperCase()})`);
      account = mergeAccountWithRules(
        {
          id: `acct-${uuid().slice(0, 8)}`,
          order_id: order?.id || undefined,
          account_number: `IF-IF-${Math.floor(1000 + Math.random() * 9000)}`,
          user_id: trader.id,
          user_email: email,
          plan_id: resolved.ok
            ? resolved.plan_id
            : str(b.plan_id || order?.plan_id || ""),
          plan_name: planName,
          account_type: "Funded",
          product_type: PRODUCT_TYPES.INSTANT,
          plan_account_size: cap,
          drawdown_mode: ddMode,
          payout_cycle: cycle,
          payout_interval_days: cycle === "monthly" ? 15 : 8,
          starting_capital: cap,
          balance: cap,
          current_equity: cap,
          open_pnl: 0,
          available_margin: cap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: cap,
          current_trading_day: istDay,
          daily_loss: 0,
          daily_loss_floor: +(cap * (1 - dailyPct / 100)).toFixed(2),
          overall_drawdown: 0,
          highest_recorded_equity: cap,
          eod_high_watermark: cap,
          intraday_peak_equity: cap,
          trailing_drawdown_floor: +(cap * (1 - trailingPct / 100)).toFixed(2),
          daily_loss_limit_pct: dailyPct,
          trailing_drawdown_pct: trailingPct,
          max_loss_limit: trailingPct,
          buffer_pct: bufferPct,
          buffer_amount: +((cap * bufferPct) / 100).toFixed(2),
          buffer_satisfied: false,
          withdrawable_profit: 0,
          payout_eligible: false,
          profit_target_pct: 0,
          min_trading_days: 0,
          total_trading_days: 0,
          no_time_limit: true,
          trades_per_day:
            b.trades_per_day != null
              ? int(b.trades_per_day)
              : int(r.trades_per_day, 0),
          profit_split: split,
          breach_policy: "close_all_and_fail",
          automation_enabled: true,
          automation_started_at: tsNow,
          assigned_by: admin.email,
          status: "Funded",
          trading_enabled: true,
          note,
          created_at: tsNow,
          updated_at: tsNow,
        },
        er,
      );
    } else if (pType === PRODUCT_TYPES.ONE_STEP) {
      const cap =
        num(b.starting_capital) ||
        num(b.account_size) ||
        num(order?.plan_account_size) ||
        100000;
      const resolved = resolveFundingProductSelection(fpCfg, {
        product_type: PRODUCT_TYPES.ONE_STEP,
        account_size: cap,
      });
      const r = resolved.ok ? resolved.rules : fpCfg.one_step;
      const targetPct = Math.max(
        1,
        num(b.profit_target_pct, num(r.profit_target_pct, 10)),
      );
      const dailyPct = Math.min(
        25,
        Math.max(
          0.5,
          num(b.daily_loss_limit_pct, num(r.daily_loss_limit_pct, 3)),
        ),
      );
      const overallPct = Math.min(
        50,
        Math.max(
          1,
          num(
            b.max_loss_limit ?? b.overall_loss_limit_pct,
            num(r.overall_loss_limit_pct, 6),
          ),
        ),
      );
      const minDays = Math.max(
        0,
        int(b.min_trading_days, int(r.min_trading_days, 3)),
      );
      const split = Math.min(
        95,
        Math.max(50, int(b.profit_split, int(r.profit_split, 80))),
      );
      const accountType =
        str(b.account_type) === "Funded" ? "Funded" : "Challenge";
      const planName =
        str(b.plan_name).trim() ||
        (resolved.ok
          ? resolved.plan_name
          : `1-Step Challenge ₹${cap.toLocaleString("en-IN")}`);
      const effectiveCap =
        accountType === "Funded" ? cap : CHALLENGE_SIMULATED_CAPITAL;
      account = mergeAccountWithRules(
        {
          id: `acct-${uuid().slice(0, 8)}`,
          order_id: order?.id || undefined,
          account_number: `${accountType === "Funded" ? "IF-1F" : "IF-1S"}-${Math.floor(1000 + Math.random() * 9000)}`,
          user_id: trader.id,
          user_email: email,
          plan_id: resolved.ok
            ? resolved.plan_id
            : str(b.plan_id || order?.plan_id || ""),
          plan_name: planName,
          plan_account_size: cap,
          account_type: accountType,
          product_type:
            accountType === "Funded"
              ? PRODUCT_TYPES.ONE_STEP_FUNDED
              : PRODUCT_TYPES.ONE_STEP,
          starting_capital: effectiveCap,
          balance: effectiveCap,
          current_equity: effectiveCap,
          open_pnl: 0,
          available_margin: effectiveCap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: effectiveCap,
          current_trading_day: istDay,
          daily_loss: 0,
          daily_loss_floor: +(effectiveCap * (1 - dailyPct / 100)).toFixed(2),
          overall_drawdown: 0,
          highest_recorded_equity: effectiveCap,
          eod_high_watermark: effectiveCap,
          intraday_peak_equity: effectiveCap,
          trailing_drawdown_floor: +(
            effectiveCap *
            (1 - overallPct / 100)
          ).toFixed(2),
          profit_target_pct: accountType === "Funded" ? 0 : targetPct,
          daily_loss_limit_pct: dailyPct,
          overall_loss_limit_pct: overallPct,
          max_loss_limit: overallPct,
          min_trading_days: accountType === "Funded" ? 0 : minDays,
          total_trading_days: 0,
          no_time_limit: true,
          trades_per_day:
            b.trades_per_day != null
              ? int(b.trades_per_day)
              : int(r.trades_per_day, 0),
          profit_split: split,
          auto_activate_funded:
            b.auto_activate_funded !== undefined
              ? Boolean(b.auto_activate_funded)
              : true,
          breach_policy: "close_all_and_fail",
          automation_enabled: true,
          automation_started_at: tsNow,
          assigned_by: admin.email,
          status: accountType === "Funded" ? "Funded" : "Active",
          trading_enabled: true,
          note,
          created_at: tsNow,
          updated_at: tsNow,
        },
        er,
      );
    } else if (pType === PRODUCT_TYPES.TWO_STEP) {
      const cap =
        num(b.starting_capital) ||
        num(b.account_size) ||
        num(order?.plan_account_size) ||
        100000;
      const resolved = resolveFundingProductSelection(fpCfg, {
        product_type: PRODUCT_TYPES.TWO_STEP,
        account_size: cap,
        option_selling_addon: Boolean(
          b.option_selling_enabled ?? order?.option_selling_enabled,
        ),
      });
      const r = resolved.ok ? resolved.rules : fpCfg.two_step;
      const targetPct = Math.max(
        1,
        num(
          b.profit_target_pct,
          num(r.phase1_profit_target_pct ?? r.profit_target_pct, 8),
        ),
      );
      const phase2TargetPct = Math.max(
        1,
        num(b.phase2_profit_target_pct, num(r.phase2_profit_target_pct, 5)),
      );
      const dailyPct = Math.min(
        25,
        Math.max(
          0.5,
          num(b.daily_loss_limit_pct, num(r.daily_loss_limit_pct, 5)),
        ),
      );
      const overallPct = Math.min(
        50,
        Math.max(
          1,
          num(
            b.max_loss_limit ?? b.overall_loss_limit_pct,
            num(r.overall_loss_limit_pct, 10),
          ),
        ),
      );
      const minDays = Math.max(
        0,
        int(b.min_trading_days, int(r.min_trading_days, 3)),
      );
      const split = Math.min(
        95,
        Math.max(50, int(b.profit_split, int(r.profit_split, 90))),
      );
      const accountType =
        str(b.account_type) === "Funded" ? "Funded" : "Challenge";
      const planName =
        str(b.plan_name).trim() ||
        (resolved.ok
          ? resolved.plan_name
          : `2-Step Challenge ₹${cap.toLocaleString("en-IN")}`);
      const optionSellingEnabled = Boolean(
        b.option_selling_enabled ?? order?.option_selling_enabled,
      );
      const effectiveCap =
        accountType === "Funded" ? cap : CHALLENGE_SIMULATED_CAPITAL;
      account = mergeAccountWithRules(
        {
          id: `acct-${uuid().slice(0, 8)}`,
          order_id: order?.id || undefined,
          account_number: `${accountType === "Funded" ? "IF-2F" : "IF-2P1"}-${Math.floor(1000 + Math.random() * 9000)}`,
          user_id: trader.id,
          user_email: email,
          plan_id: resolved.ok
            ? resolved.plan_id
            : str(b.plan_id || order?.plan_id || ""),
          plan_name: planName,
          plan_account_size: cap,
          account_type: accountType,
          product_type:
            accountType === "Funded"
              ? PRODUCT_TYPES.TWO_STEP_FUNDED
              : PRODUCT_TYPES.TWO_STEP,
          phase: accountType === "Funded" ? undefined : 1,
          starting_capital: effectiveCap,
          balance: effectiveCap,
          current_equity: effectiveCap,
          open_pnl: 0,
          available_margin: effectiveCap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: effectiveCap,
          current_trading_day: istDay,
          daily_loss: 0,
          daily_loss_floor: +(effectiveCap * (1 - dailyPct / 100)).toFixed(2),
          overall_drawdown: 0,
          highest_recorded_equity: effectiveCap,
          eod_high_watermark: effectiveCap,
          intraday_peak_equity: effectiveCap,
          trailing_drawdown_floor: +(
            effectiveCap *
            (1 - overallPct / 100)
          ).toFixed(2),
          profit_target_pct: accountType === "Funded" ? 0 : targetPct,
          phase1_profit_target_pct: targetPct,
          phase2_profit_target_pct: phase2TargetPct,
          daily_loss_limit_pct: dailyPct,
          overall_loss_limit_pct: overallPct,
          max_loss_limit: overallPct,
          min_trading_days: accountType === "Funded" ? 0 : minDays,
          total_trading_days: 0,
          no_time_limit: true,
          trades_per_day:
            b.trades_per_day != null
              ? int(b.trades_per_day)
              : int(r.trades_per_day, 0),
          profit_split: split,
          option_selling_enabled: optionSellingEnabled,
          auto_activate_funded:
            b.auto_activate_funded !== undefined
              ? Boolean(b.auto_activate_funded)
              : true,
          breach_policy: "close_all_and_fail",
          automation_enabled: true,
          automation_started_at: tsNow,
          assigned_by: admin.email,
          status: accountType === "Funded" ? "Funded" : "Active",
          trading_enabled: true,
          note,
          created_at: tsNow,
          updated_at: tsNow,
        },
        er,
      );
    } else {
      const cap =
        num(b.starting_capital) ||
        num(b.account_size) ||
        num(selectedPlan?.account_size) ||
        num(order?.plan_account_size);
      if (!cap || cap <= 0) fail(400, "Account capital must be greater than 0");
      const accountType =
        str(b.account_type) === "Funded" ? "Funded" : "Challenge";
      const planName =
        str(b.plan_name).trim() ||
        selectedPlan?.name ||
        order?.plan_name ||
        (accountType === "Funded" ? "IndiFunded Pro" : "IndiFunded Standard");
      const profitSplit = Math.min(
        95,
        Math.max(50, int(b.profit_split, int(er.profit_split, 70))),
      );
      const maxLoss = Math.min(
        50,
        Math.max(1, num(b.max_loss_limit, num(er.max_loss_limit, 20))),
      );
      const dailyLoss = Math.min(
        25,
        Math.max(
          0.5,
          num(b.daily_loss_limit_pct, num(er.daily_loss_limit_pct, 5)),
        ),
      );
      const profitTargetPct = Math.max(
        0,
        num(
          b.profit_target_pct,
          accountType === "Funded" ? 0 : num(er.profit_target_pct, 8),
        ),
      );
      const minDays = Math.max(
        0,
        int(
          b.min_trading_days,
          accountType === "Funded" ? 0 : int(er.min_trading_days, 10),
        ),
      );
      const totalDays = Math.max(
        0,
        int(b.total_trading_days, int(er.total_trading_days, 30)),
      );
      const tradesPerDay = Math.max(
        0,
        int(b.trades_per_day, int(er.trades_per_day, 5)),
      );
      const explicitAdminPoints =
        b.profit_target_points != null &&
        Number.isFinite(Number(b.profit_target_points))
          ? Math.max(0, int(b.profit_target_points, 0))
          : null;
      const explicitAdminPct = b.profit_target_pct != null;
      let targetPoints = 0;
      if (accountType !== "Funded") {
        if (explicitAdminPoints !== null) {
          targetPoints = explicitAdminPoints;
        } else if (!explicitAdminPct) {
          const orderSnapPts = int(
            order?.product_config_snapshot?.profit_target_points ??
              order?.profit_target_points,
            0,
          );
          targetPoints =
            int(selectedPlan?.profit_target_points, 0) || orderSnapPts;
        }
      }
      const prefix = accountType === "Funded" ? "IF-FD" : "IF-CH";
      const effectiveCap =
        accountType === "Funded" ? cap : CHALLENGE_SIMULATED_CAPITAL;
      account = mergeAccountWithRules(
        {
          id: `acct-${uuid().slice(0, 8)}`,
          order_id: order?.id || undefined,
          account_number: `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`,
          user_id: trader.id,
          user_email: email,
          plan_id: selectedPlan?.id || str(b.plan_id || order?.plan_id || ""),
          plan_name: planName,
          plan_account_size: cap,
          account_type: accountType,
          product_type: PRODUCT_TYPES.CLASSIC,
          ...(targetPoints > 0
            ? {
                profit_target_points: targetPoints,
                points_earned: 0,
                points_remaining: targetPoints,
                points_progress_pct: 0,
                is_classic_points_mode: true,
              }
            : explicitAdminPct && accountType !== "Funded"
              ? { profit_target_points: 0, is_classic_points_mode: false }
              : {}),
          starting_capital: effectiveCap,
          balance: effectiveCap,
          current_equity: effectiveCap,
          open_pnl: 0,
          available_margin: effectiveCap,
          used_margin: 0,
          realized_pnl: 0,
          daily_starting_balance: effectiveCap,
          current_trading_day: istDay,
          daily_loss: 0,
          daily_loss_floor: +(effectiveCap * (1 - dailyLoss / 100)).toFixed(2),
          overall_drawdown: 0,
          trailing_drawdown_floor: +(
            effectiveCap *
            (1 - maxLoss / 100)
          ).toFixed(2),
          profit_target_pct: profitTargetPct,
          profit_split: profitSplit,
          max_loss_limit: maxLoss,
          daily_loss_limit_pct: dailyLoss,
          min_trading_days: minDays,
          total_trading_days: totalDays,
          trades_per_day: tradesPerDay,
          auto_activate_funded:
            b.auto_activate_funded !== undefined
              ? Boolean(b.auto_activate_funded)
              : true,
          automation_enabled: true,
          automation_started_at: tsNow,
          assigned_by: admin.email,
          status: accountType === "Funded" ? "Funded" : "Active",
          trading_enabled: true,
          note,
          created_at: tsNow,
          updated_at: tsNow,
        },
        er,
      );
    }

    await db.put("trader_accounts", account);
    const evalRes = await evaluateAccountRisk({
      db,
      account,
      origin: url.origin,
      appendEmailLog,
    }).catch(() => ({ account }));
    const savedAccount = evalRes?.account || account;

    const tx = {
      id: uuid(),
      user_id: trader.id,
      user_email: email,
      account_id: savedAccount.id,
      account_number: savedAccount.account_number,
      kind: savedAccount.status === "Funded" ? "funded_allocation" : "credit",
      amount: savedAccount.starting_capital,
      balance_after: savedAccount.balance,
      note: `${savedAccount.plan_name} (${savedAccount.account_type}) — ${note}`,
      admin_email: admin.email,
      created_at: tsNow,
    };
    await db.put("fund_transactions", tx);
    await db.put("risk_events", {
      id: `re-${uuid().slice(0, 8)}`,
      account_id: savedAccount.id,
      account_number: savedAccount.account_number,
      user_id: trader.id,
      user_email: email,
      product_type: getAccountProductType(savedAccount),
      event_type: "CHALLENGE_ASSIGNED",
      title: `Challenge Assigned & Automation Started (${savedAccount.account_number})`,
      detail: `${savedAccount.plan_name} (₹${num(savedAccount.starting_capital).toLocaleString("en-IN")}) assigned by ${admin.email}. Automated rules active.`,
      metrics: {
        starting_capital: savedAccount.starting_capital,
        profit_target_pct: savedAccount.profit_target_pct,
        daily_loss_limit_pct: savedAccount.daily_loss_limit_pct,
        max_loss_limit: savedAccount.max_loss_limit,
        trades_per_day: savedAccount.trades_per_day,
        profit_split: savedAccount.profit_split,
      },
      created_at: tsNow,
    });
    await db.put("user_notifications", {
      id: `nt-${uuid().slice(0, 8)}`,
      user_id: trader.id,
      type: "progress",
      title: `Challenge Assigned: ${savedAccount.account_number}`,
      body: `${savedAccount.plan_name} is now live. Automated risk rules and tracking are active.`,
      time: tsNow.slice(0, 10),
      read: false,
      created_at: tsNow,
    });
    return { account: savedAccount, transaction: tx };
  };

  if ((p = is("POST", "/admin/users/:id/accounts"))) {
    const admin = await currentAdmin();
    const trader = await db.get("users", p.id);
    if (!trader) fail(404, "Trader not found");
    const b = await body();
    const res = await createChallengeAccountForTrader({ trader, b, admin });
    return json(res);
  }
  if ((p = is("POST", "/admin/orders/:id/assign-challenge"))) {
    const admin = await currentAdmin();
    const order = await db.get("orders", p.id);
    if (!order) fail(404, "Order not found");
    const b = await body().catch(() => ({}));
    const email = str(b.customer_email || order.customer_email)
      .trim()
      .toLowerCase();
    if (!email) fail(400, "Order customer email is missing");

    let trader =
      (order.user_id
        ? await db.get("users", order.user_id).catch(() => null)
        : null) ||
      (await db.findOne(
        "users",
        (u) => str(u.email).trim().toLowerCase() === email,
      ));
    if (!trader) {
      const name =
        str(b.customer_name || order.customer_name).trim() ||
        email.split("@")[0];
      const first = (name.split(" ")[0] || "TRADER").toUpperCase();
      const tempPw = `${first}@1234`;
      let userId = uuid();
      if (sbAuth) {
        const { data } = await sbAuth.auth.admin
          .createUser({
            email,
            password: tempPw,
            email_confirm: true,
            user_metadata: { name, phone: str(order.customer_phone) },
          })
          .catch(() => ({ data: null }));
        if (data?.user?.id) userId = data.user.id;
      }
      await db.put("local_credentials", {
        id: userId,
        email,
        password_hash: hashLocalPassword(tempPw),
        created_at: now(),
      });
      trader = {
        id: userId,
        email,
        name,
        phone: str(order.customer_phone),
        apk_username: email,
        apk_password: tempPw,
        login_password: tempPw,
        kyc: {},
        created_at: now(),
      };
      await db.put("users", trader);
    }

    const existingAcct = await db.findOne(
      "trader_accounts",
      (a) => a.order_id === order.id,
    );
    let account;
    let transaction = null;
    if (existingAcct && !b.replace_existing) {
      const er = await getEvalRiskSettings();
      const nextAccount = {
        ...existingAcct,
        ...(b.starting_capital
          ? existingAcct.account_type === "Funded" ||
            getAccountProductType(existingAcct) === PRODUCT_TYPES.INSTANT
            ? {
                plan_account_size: num(b.starting_capital),
                starting_capital: num(b.starting_capital),
                balance: num(b.starting_capital),
                available_margin: num(b.starting_capital),
              }
            : {
                plan_account_size: num(b.starting_capital),
                starting_capital: CHALLENGE_SIMULATED_CAPITAL,
                balance: CHALLENGE_SIMULATED_CAPITAL,
                available_margin: CHALLENGE_SIMULATED_CAPITAL,
              }
          : {}),
        ...(b.plan_name ? { plan_name: str(b.plan_name).trim() } : {}),
        ...(b.profit_target_pct != null
          ? { profit_target_pct: num(b.profit_target_pct) }
          : {}),
        ...(b.daily_loss_limit_pct != null
          ? { daily_loss_limit_pct: num(b.daily_loss_limit_pct) }
          : {}),
        ...(b.max_loss_limit != null
          ? {
              max_loss_limit: num(b.max_loss_limit),
              overall_loss_limit_pct: num(b.max_loss_limit),
              trailing_drawdown_pct: num(b.max_loss_limit),
            }
          : {}),
        ...(b.min_trading_days != null
          ? { min_trading_days: int(b.min_trading_days) }
          : {}),
        ...(b.total_trading_days != null
          ? { total_trading_days: int(b.total_trading_days) }
          : {}),
        ...(b.trades_per_day != null
          ? { trades_per_day: int(b.trades_per_day) }
          : {}),
        ...(b.profit_split != null
          ? { profit_split: int(b.profit_split) }
          : {}),
        automation_enabled: true,
        automation_started_at: existingAcct.automation_started_at || now(),
        assigned_by: admin.email,
        trading_enabled: !["Failed", "Passed"].includes(
          str(existingAcct.status),
        ),
        updated_at: now(),
      };
      const merged = mergeAccountWithRules(nextAccount, er);
      await db.put("trader_accounts", merged);
      const evalRes = await evaluateAccountRisk({
        db,
        account: merged,
        origin: url.origin,
        appendEmailLog,
      }).catch(() => ({ account: merged }));
      account = evalRes?.account || merged;
    } else {
      const created = await createChallengeAccountForTrader({
        trader,
        b: {
          account_type: "Challenge",
          ...b,
        },
        admin,
        order,
      });
      account = created.account;
      transaction = created.transaction;
    }

    const updatedOrder = {
      ...order,
      user_id: trader.id,
      status: "completed",
      assigned_challenge_at: now(),
      assigned_by: admin.email,
      assigned_account_id: account.id,
      assigned_account_number: account.account_number,
      assigned_plan_name: account.plan_name,
      updated_at: now(),
    };
    await db.put("orders", updatedOrder);
    return json({
      order: updatedOrder,
      account,
      transaction,
      automation_started: true,
    });
  }
  if ((p = is("PATCH", "/admin/accounts/:id"))) {
    const admin = await currentAdmin();
    const old = await db.get("trader_accounts", p.id);
    if (!old) fail(404, "Account not found");
    const b = await body();
    const upd = { ...old };
    if (
      b.status &&
      ["Active", "Funded", "Passed", "Completed", "Failed"].includes(
        str(b.status),
      )
    ) {
      upd.status = str(b.status);
    }
    if (
      b.account_type &&
      ["Challenge", "Funded"].includes(str(b.account_type))
    ) {
      upd.account_type = str(b.account_type);
    }
    if (b.plan_name != null && str(b.plan_name).trim()) {
      upd.plan_name = str(b.plan_name).trim().slice(0, 80);
    }
    if (b.note != null) upd.note = str(b.note).trim().slice(0, 300);
    if (
      b.starting_capital != null &&
      Number.isFinite(Number(b.starting_capital))
    ) {
      upd.starting_capital = Math.max(
        0,
        +Number(b.starting_capital).toFixed(2),
      );
    }
    if (b.balance != null && Number.isFinite(Number(b.balance))) {
      const nextBal = Math.max(0, +Number(b.balance).toFixed(2));
      const diff = +(nextBal - num(old.balance)).toFixed(2);
      upd.balance = nextBal;
      upd.available_margin = Math.max(
        0,
        +(nextBal - num(upd.used_margin)).toFixed(2),
      );
      if (diff !== 0) {
        await db.put("fund_transactions", {
          id: uuid(),
          user_id: old.user_id,
          user_email: old.user_email,
          account_id: old.id,
          account_number: old.account_number,
          kind: diff > 0 ? "credit" : "debit",
          amount: Math.abs(diff),
          balance_after: nextBal,
          note: str(b.note).trim() || "Admin direct balance update",
          admin_email: admin.email,
          created_at: now(),
        });
      }
    }
    if (b.realized_pnl != null && Number.isFinite(Number(b.realized_pnl))) {
      upd.realized_pnl = +Number(b.realized_pnl).toFixed(2);
    }
    if (
      b.profit_target_points != null &&
      Number.isFinite(Number(b.profit_target_points))
    ) {
      upd.profit_target_points = Math.max(0, int(b.profit_target_points, 0));
      upd.is_classic_points_mode =
        isClassicProduct(upd) && upd.profit_target_points > 0;
    }
    if (b.profit_target_pct != null)
      upd.profit_target_pct = Math.max(
        isClassicProduct(upd) ? 1 : 0,
        num(b.profit_target_pct),
      );
    if (b.max_loss_limit != null && Number.isFinite(Number(b.max_loss_limit))) {
      const nextMax = Math.max(0.5, Math.min(50, num(b.max_loss_limit)));
      upd.max_loss_limit = nextMax;
      if (getAccountProductType(upd) === PRODUCT_TYPES.INSTANT) {
        upd.trailing_drawdown_pct = nextMax;
      } else if (
        [
          PRODUCT_TYPES.ONE_STEP,
          PRODUCT_TYPES.ONE_STEP_FUNDED,
          PRODUCT_TYPES.TWO_STEP,
          PRODUCT_TYPES.TWO_STEP_PHASE2,
          PRODUCT_TYPES.TWO_STEP_FUNDED,
        ].includes(getAccountProductType(upd))
      ) {
        upd.overall_loss_limit_pct = nextMax;
      }
    }
    if (
      b.trailing_drawdown_pct != null &&
      Number.isFinite(Number(b.trailing_drawdown_pct))
    ) {
      const nextTrail = Math.max(
        0.5,
        Math.min(50, num(b.trailing_drawdown_pct)),
      );
      upd.trailing_drawdown_pct = nextTrail;
      if (getAccountProductType(upd) === PRODUCT_TYPES.INSTANT) {
        upd.max_loss_limit = nextTrail;
      }
    }
    if (
      b.drawdown_mode != null &&
      ["intraday", "eod"].includes(String(b.drawdown_mode).toLowerCase()) &&
      getAccountProductType(upd) === PRODUCT_TYPES.INSTANT
    ) {
      upd.drawdown_mode = String(b.drawdown_mode).toLowerCase();
    }
    if (b.buffer_pct != null && Number.isFinite(Number(b.buffer_pct))) {
      upd.buffer_pct = Math.max(0, Math.min(25, num(b.buffer_pct)));
    }
    if (b.daily_loss_limit_pct != null)
      upd.daily_loss_limit_pct = Math.max(
        0.5,
        Math.min(25, num(b.daily_loss_limit_pct)),
      );
    if (b.consistency_rule_pct != null) {
      upd.consistency_rule_pct = normalizeConsistencyRulePct(
        b.consistency_rule_pct,
        100,
      );
    }
    if (b.min_trading_days != null)
      upd.min_trading_days = Math.max(0, int(b.min_trading_days));
    if (b.total_trading_days != null)
      upd.total_trading_days = Math.max(
        isClassicProduct(upd) ? 1 : 0,
        int(b.total_trading_days),
      );
    if (b.trades_per_day != null)
      upd.trades_per_day = Math.max(
        isClassicProduct(upd) ? 1 : 0,
        int(b.trades_per_day),
      );
    if (b.profit_accuracy_pct != null)
      upd.profit_accuracy_pct = Math.max(
        1,
        Math.min(100, num(b.profit_accuracy_pct)),
      );
    if (b.profit_split != null)
      upd.profit_split = Math.max(50, Math.min(95, int(b.profit_split)));
    if (b.trading_days_done != null)
      upd.trading_days_done = Math.max(0, int(b.trading_days_done));
    if (b.days_elapsed != null)
      upd.days_elapsed = Math.max(0, int(b.days_elapsed));
    if (typeof b.custom_rules_override === "boolean") {
      upd.custom_rules_override = b.custom_rules_override;
    }
    if (b.status) {
      upd.trading_enabled = !["Failed", "Passed", "Completed"].includes(
        upd.status,
      );
    }
    upd.updated_at = now();
    await db.put("trader_accounts", upd);
    return json(upd);
  }
  if ((p = is("POST", "/admin/accounts/:id/reset"))) {
    const admin = await currentAdmin();
    const acct = await db.get("trader_accounts", p.id);
    if (!acct) fail(404, "Account not found");
    const openPositions = (await db.all("virtual_positions")).filter(
      (pos) => pos.account_id === acct.id && pos.qty !== 0,
    );
    for (const pos of openPositions) {
      await db.put("virtual_positions", {
        ...pos,
        qty: 0,
        margin_used: 0,
        status: "Reset",
        updated_at: now(),
      });
    }
    const isChallengeReset =
      String(acct.account_type || "Challenge") !== "Funded" &&
      getAccountProductType(acct) !== PRODUCT_TYPES.INSTANT;
    const planCap =
      num(acct.plan_account_size) ||
      num(acct.starting_capital) ||
      CHALLENGE_SIMULATED_CAPITAL;
    const cap = isChallengeReset ? CHALLENGE_SIMULATED_CAPITAL : planCap;
    const resetFloorPct = num(
      acct.trailing_drawdown_pct,
      num(acct.max_loss_limit, 5),
    );
    const resetAcct = {
      ...acct,
      starting_capital: cap,
      balance: cap,
      current_equity: cap,
      open_pnl: 0,
      available_margin: cap,
      used_margin: 0,
      realized_pnl: 0,
      daily_starting_balance: cap,
      current_trading_day: getIstDateKey(now()),
      daily_loss: 0,
      overall_drawdown: 0,
      highest_recorded_equity: cap,
      eod_high_watermark: cap,
      intraday_peak_equity: cap,
      trailing_drawdown_floor: +(cap * (1 - resetFloorPct / 100)).toFixed(2),
      trading_days_done: 0,
      profitable_days_done: 0,
      days_elapsed: 0,
      buffer_satisfied: false,
      withdrawable_profit: 0,
      payout_eligible: false,
      trading_enabled: true,
      breached_at: null,
      breach_code: null,
      breach_reason: null,
      status: acct.account_type === "Funded" ? "Funded" : "Active",
      updated_at: now(),
    };
    await db.put("trader_accounts", resetAcct);
    await db.put("fund_transactions", {
      id: uuid(),
      user_id: acct.user_id,
      user_email: acct.user_email,
      account_id: acct.id,
      account_number: acct.account_number,
      kind: "reset",
      amount: cap,
      balance_after: cap,
      note: `Account reset by admin (${admin.email})`,
      admin_email: admin.email,
      created_at: now(),
    });
    return json({
      account: resetAcct,
      cleared_positions: openPositions.length,
    });
  }
  if ((p = is("POST", "/admin/accounts/:id/positions/:posId/close"))) {
    const admin = await currentAdmin();
    const acct = await db.get("trader_accounts", p.id);
    if (!acct) fail(404, "Account not found");
    const pos = await db.get("virtual_positions", p.posId);
    if (!pos || pos.account_id !== acct.id || pos.qty === 0)
      fail(404, "Open position not found");
    const { getQuotes, resolveInstrument } = await import("./market-data");
    const inst = resolveInstrument(pos.symbol);
    const qRes = await getQuotes([inst.symbol]);
    const quotePrice = num(qRes.quotes?.[0]?.ltp);
    if (!quotePrice)
      fail(
        503,
        "A verified market price is unavailable. Please try again later.",
      );
    const exitPrice = +quotePrice.toFixed(2);
    const absQty = Math.abs(pos.qty);
    const isLong = pos.qty > 0;
    const pnl = +(
      (isLong ? exitPrice - num(pos.avg) : num(pos.avg) - exitPrice) * absQty
    ).toFixed(2);
    const tradeDoc = {
      id: uuid(),
      user_id: acct.user_id,
      account_id: acct.id,
      symbol: pos.symbol,
      exchange: pos.exchange || inst.exchange,
      side: isLong ? "BUY" : "SELL",
      qty: absQty,
      entry: pos.avg,
      exit: exitPrice,
      pnl,
      pts: computeTradePoints({
        side: isLong ? "BUY" : "SELL",
        entry: pos.avg,
        exit: exitPrice,
        qty: absQty,
        pnl,
      }),
      note: `Squared off by admin (${admin.email})`,
      in: str(pos.created_at || now()).slice(11, 16) || "09:15",
      out: now().slice(11, 16) || "15:30",
      created_at: now(),
    };
    await db.put("virtual_trades", tradeDoc);
    await db.put("virtual_positions", {
      ...pos,
      qty: 0,
      margin_used: 0,
      status: "Closed",
      updated_at: now(),
    });
    const nextBalance = +(num(acct.balance) + pnl).toFixed(2);
    const nextUsed = Math.max(
      0,
      +(num(acct.used_margin) - num(pos.margin_used)).toFixed(2),
    );
    const nextAvail = Math.max(0, +(nextBalance - nextUsed).toFixed(2));
    const updatedAcct = {
      ...acct,
      balance: nextBalance,
      used_margin: nextUsed,
      available_margin: nextAvail,
      realized_pnl: +(num(acct.realized_pnl) + pnl).toFixed(2),
      updated_at: now(),
    };
    await db.put("trader_accounts", updatedAcct);
    return json({ account: updatedAcct, trade: tradeDoc });
  }
  if ((p = is("POST", "/admin/users/:id/send-welcome"))) {
    await currentAdmin();
    const trader = await db.get("users", p.id);
    if (!trader || !trader.email) fail(404, "Trader not found");
    const stored = await db.get("settings", "email_config");
    const { resolveEmailConfig } = await import("./mailer");
    const cfg = resolveEmailConfig(stored);
    if (!cfg.smtp_user || !cfg.smtp_password) {
      fail(
        400,
        "Business Gmail is not configured yet. Save Gmail credentials in /admin/email first.",
      );
    }
    const res = await triggerWelcomeEmailOnce(trader, { force: true });
    if (!res?.sent) {
      fail(400, res?.reason || "Failed to send welcome email");
    }
    return json({
      ok: true,
      to: trader.email,
      from: res.from || cfg.from_email || cfg.smtp_user,
      messageId: res.messageId,
      accepted: res.accepted || [trader.email],
      response: res.response || "",
    });
  }
  if ((p = is("DELETE", "/admin/users/:id"))) {
    await currentAdmin();
    if (sb) {
      const { data: isAdm } = await sb
        .from("user_roles")
        .select("id")
        .eq("user_id", p.id)
        .eq("role", "admin");
      if (isAdm && isAdm.length) fail(403, "Cannot delete an admin user");
    }
    if (sbAuth) {
      await sbAuth.auth.admin.deleteUser(p.id).catch(() => null);
    }
    const trader = await db.get("users", p.id);
    const email = str(trader?.email).toLowerCase();
    await db.del("users", p.id);
    await db.del("local_credentials", p.id).catch(() => null);
    const accts = (await db.all("trader_accounts")).filter(
      (a) =>
        a.user_id === p.id ||
        (email && str(a.user_email).toLowerCase() === email),
    );
    for (const a of accts)
      await db.del("trader_accounts", a.id).catch(() => null);
    const positions = (await db.all("virtual_positions")).filter(
      (pos) => pos.user_id === p.id,
    );
    for (const pos of positions)
      await db.del("virtual_positions", pos.id).catch(() => null);
    const notifs = (await db.all("user_notifications")).filter(
      (n) => n.user_id === p.id,
    );
    for (const n of notifs)
      await db.del("user_notifications", n.id).catch(() => null);
    return json({ ok: true });
  }

  // ===== Generic admin CRUD collections =====
  // Plans
  if (is("GET", "/plans")) {
    const plansList = await db.all("plans");
    const effective = plansList.length > 0 ? plansList : DEFAULT_PLANS;
    return publicJson(request, [...effective].sort(byNum("order")));
  }
  if ((p = is("GET", "/plans/:id"))) {
    let pl = await db.get("plans", p.id);
    if (!pl && (await db.all("plans")).length === 0) {
      pl = DEFAULT_PLANS.find((item) => item.id === p.id) || null;
    }
    if (!pl) fail(404, "Plan not found");
    return publicJson(request, pl);
  }
  if (is("POST", "/plans")) {
    await currentAdmin();
    const doc = await db.put("plans", {
      id: uuid(),
      ...planFields(await body()),
      created_at: now(),
    });
    bumpSync("plans");
    return json(doc);
  }
  if ((p = is("PUT", "/plans/:id"))) {
    await currentAdmin();
    const old = await db.get("plans", p.id);
    const doc = await db.put("plans", {
      ...(old || { id: p.id, created_at: now() }),
      ...planFields(await body()),
      id: old?.id || p.id,
    });
    bumpSync("plans");
    return json(doc);
  }
  if ((p = is("DELETE", "/plans/:id"))) {
    await currentAdmin();
    await db.del("plans", p.id);
    bumpSync("plans");
    return json({ ok: true });
  }

  // Blogs
  if (is("GET", "/blogs"))
    return publicJson(
      request,
      (await db.all("blogs"))
        .filter((b) => b.published)
        .sort(byDesc("created_at")),
    );
  if (is("GET", "/blogs/all")) {
    await currentAdmin();
    return json((await db.all("blogs")).sort(byDesc("created_at")));
  }
  if ((p = is("GET", "/blogs/:slug"))) {
    const b = await db.findOne("blogs", (x) => x.slug === p.slug);
    if (!b) fail(404, "Blog not found");
    if (!b.published) {
      const adm = await currentAdmin().catch(() => null);
      if (!adm) fail(404, "Blog not found");
      return json(b);
    }
    return publicJson(request, b);
  }
  if (is("POST", "/blogs")) {
    await currentAdmin();
    const f = blogFields(await body());
    if (await db.findOne("blogs", (x) => x.slug === f.slug))
      fail(400, "Slug already exists");
    const doc = await db.put("blogs", { id: uuid(), ...f, created_at: now() });
    bumpSync("blogs");
    return json(doc);
  }
  if ((p = is("PUT", "/blogs/:id"))) {
    await currentAdmin();
    const old = await db.get("blogs", p.id);
    if (!old) fail(404, "Blog not found");
    const doc = await db.put("blogs", { ...old, ...blogFields(await body()) });
    bumpSync("blogs");
    return json(doc);
  }
  if ((p = is("DELETE", "/blogs/:id"))) {
    await currentAdmin();
    await db.del("blogs", p.id);
    bumpSync("blogs");
    return json({ ok: true });
  }

  // Leads
  if (is("POST", "/leads")) {
    const b = await body();
    if (!str(b.first_name)) fail(422, "first_name is required");
    const lead = {
      id: uuid(),
      first_name: str(b.first_name).slice(0, 200),
      last_name: str(b.last_name).slice(0, 200),
      email: requireEmail(b.email),
      phone: str(b.phone).slice(0, 50),
      city: str(b.city).slice(0, 200),
      challenge_type: str(b.challenge_type).slice(0, 200),
      platform: str(b.platform).slice(0, 200),
      message: str(b.message).slice(0, 5000),
      created_at: now(),
    };
    return json(await db.put("leads", lead));
  }
  if (is("GET", "/leads")) {
    await currentAdmin();
    return json((await db.all("leads")).sort(byDesc("created_at")));
  }
  if ((p = is("DELETE", "/leads/:id"))) {
    await currentAdmin();
    await db.del("leads", p.id);
    return json({ ok: true });
  }

  // Trader stories: signed-in traders submit, admin approves, public sees approved only
  if (is("GET", "/stories")) {
    const all = (await db.all("stories"))
      .filter((s) => s.status === "approved")
      .sort(byDesc("created_at"));
    return publicJson(
      request,
      all.map(({ email, ...rest }) => rest),
    );
  }
  if (is("POST", "/stories")) {
    const user = await currentUser();
    const b = await body();
    const story = str(b.story).trim().slice(0, 2000);
    if (story.length < 20) fail(422, "Story must be at least 20 characters");
    const rating = Math.min(5, Math.max(1, int(b.rating) || 5));
    return json(
      await db.put("stories", {
        id: uuid(),
        name: str(b.name || user.name).slice(0, 80),
        city: str(b.city).slice(0, 60),
        title: str(b.title).slice(0, 120),
        story,
        rating,
        video_url: str(b.video_url).slice(0, 300),
        payout_amount: num(b.payout_amount),
        email: user.email,
        status: "pending",
        created_at: now(),
      }),
    );
  }
  if (is("GET", "/admin/stories")) {
    await currentAdmin();
    return json((await db.all("stories")).sort(byDesc("created_at")));
  }
  if (is("POST", "/admin/stories")) {
    const admin = await currentAdmin();
    const b = await body();
    const story = str(b.story).trim().slice(0, 2000);
    const name = str(b.name).trim().slice(0, 80);
    if (!name) fail(422, "Trader name is required");
    if (story.length < 15) fail(422, "Story must be at least 15 characters");
    const rating = Math.min(5, Math.max(1, int(b.rating) || 5));
    const st = ["approved", "rejected", "pending"].includes(str(b.status))
      ? str(b.status)
      : "approved";
    const doc = await db.put("stories", {
      id: uuid(),
      name,
      city: str(b.city).trim().slice(0, 60),
      title: str(b.title).trim().slice(0, 120),
      story,
      rating,
      video_url: str(b.video_url).trim().slice(0, 500),
      payout_amount: num(b.payout_amount),
      email: str(b.email || admin.email).slice(0, 120),
      status: st,
      posted_by_admin: true,
      created_at: now(),
    });
    bumpSync("stories");
    return json(doc);
  }
  if ((p = is("PUT", "/admin/stories/:id"))) {
    await currentAdmin();
    const old = await db.get("stories", p.id);
    if (!old) fail(404, "Not found");
    const b = await body();
    const next = { ...old };
    if (b.status != null) {
      const st = str(b.status);
      if (!["approved", "rejected", "pending"].includes(st))
        fail(422, "Invalid status");
      next.status = st;
    }
    if (b.name != null) next.name = str(b.name).trim().slice(0, 80);
    if (b.city != null) next.city = str(b.city).trim().slice(0, 60);
    if (b.title != null) next.title = str(b.title).trim().slice(0, 120);
    if (b.story != null) next.story = str(b.story).trim().slice(0, 2000);
    if (b.rating != null)
      next.rating = Math.min(5, Math.max(1, int(b.rating) || 5));
    if (b.video_url != null)
      next.video_url = str(b.video_url).trim().slice(0, 500);
    if (b.payout_amount != null) next.payout_amount = num(b.payout_amount);
    const doc = await db.put("stories", next);
    bumpSync("stories");
    return json(doc);
  }
  if ((p = is("DELETE", "/admin/stories/:id"))) {
    await currentAdmin();
    await db.del("stories", p.id);
    bumpSync("stories");
    return json({ ok: true });
  }

  // Public trust stats + payout verification (no private fields returned)
  if (is("GET", "/public/stats")) {
    const [users, certs, payouts] = await Promise.all([
      db.all("users"),
      db.all("certificates"),
      db.all("payout_requests"),
    ]);
    return publicJson(
      request,
      {
        traders: users.length,
        certificates: certs.filter((c) => c.visible).length,
        payouts:
          payouts.filter((x) =>
            ["paid", "approved", "completed"].includes(
              str(x.status).toLowerCase(),
            ),
          ).length + certs.filter((c) => c.visible).length,
      },
      {},
      { maxAge: 60, swr: 180 },
    );
  }
  if (is("GET", "/public/verify-payout")) {
    const q = str(url.searchParams.get("q")).trim().toLowerCase().slice(0, 120);
    if (q.length < 2) fail(404, "Not found");
    const certs = (await db.all("certificates")).filter((c) => c.visible);
    const exactHits = certs.filter(
      (c) =>
        str(c.id).toLowerCase() === q ||
        str(c.certificate_code).toLowerCase() === q ||
        str(c.payout_id).toLowerCase() === q,
    );
    const hits = exactHits.length
      ? exactHits
      : certs.filter((c) => str(c.trader_name).toLowerCase().includes(q));
    if (!hits.length) fail(404, "Not found");
    return json(
      hits.slice(0, 20).map((c) => ({
        id: c.id,
        certificate_code: c.certificate_code || "",
        payout_id: c.payout_id || "",
        trader_name: c.trader_name,
        amount: c.amount,
        plan: c.plan || "",
        account_size: c.account_size || 0,
        date: c.payout_date,
        image_url: c.image_url || "",
        verification_url: c.verification_url || "",
        utr_last4: c.utr_last4 || "",
      })),
    );
  }

  // Certificates & Reusable Certificate Design Template
  if (is("GET", "/admin/certificate-template")) {
    await currentAdmin();
    const doc = await db.get("settings", "cert_template");
    return json(doc || { id: "cert_template", design_url: "", layout: null });
  }
  if (is("PUT", "/admin/certificate-template")) {
    await currentAdmin();
    const b = await body();
    const doc = {
      id: "cert_template",
      design_url: str(b.design_url),
      layout: b.layout && typeof b.layout === "object" ? b.layout : null,
      updated_at: now(),
    };
    return json(await db.put("settings", doc));
  }
  if (is("GET", "/certificates"))
    return publicJson(
      request,
      (await db.all("certificates"))
        .filter((c) => c.visible)
        .sort(byNum("order")),
    );
  if (is("GET", "/certificates/all")) {
    await currentAdmin();
    return json((await db.all("certificates")).sort(byNum("order")));
  }
  if (is("POST", "/certificates")) {
    await currentAdmin();
    const doc = await db.put("certificates", {
      id: uuid(),
      ...certFields(await body()),
      created_at: now(),
    });
    bumpSync("certificates");
    return json(doc);
  }
  if ((p = is("PUT", "/certificates/:id"))) {
    await currentAdmin();
    const old = await db.get("certificates", p.id);
    if (!old) fail(404, "Certificate not found");
    const doc = await db.put("certificates", {
      ...old,
      ...certFields(await body(), old.certificate_code),
    });
    bumpSync("certificates");
    return json(doc);
  }
  if ((p = is("DELETE", "/certificates/:id"))) {
    await currentAdmin();
    await db.del("certificates", p.id);
    bumpSync("certificates");
    return json({ ok: true });
  }

  // Payout requests
  if (is("POST", "/payout-requests")) {
    const b = await body();
    const amount = num(b.amount);
    const methodName = str(b.method) || "upi";
    if (!str(b.full_name) || !str(b.phone))
      fail(422, "Name and phone are required");
    if (amount <= 0) fail(400, "Amount must be greater than 0");
    if (!["upi", "bank"].includes(methodName))
      fail(400, "Invalid payout method");
    if (methodName === "upi" && !str(b.upi_id).trim())
      fail(400, "UPI ID is required for UPI payouts");
    if (
      methodName === "bank" &&
      !(str(b.account_number).trim() && str(b.ifsc).trim())
    )
      fail(400, "Bank account number and IFSC are required for bank payouts");
    const req = {
      id: uuid(),
      full_name: str(b.full_name),
      email: requireEmail(b.email),
      phone: str(b.phone),
      account_id: str(b.account_id),
      plan: str(b.plan),
      amount,
      method: methodName,
      upi_id: str(b.upi_id),
      bank_name: str(b.bank_name),
      account_number: str(b.account_number),
      ifsc: str(b.ifsc),
      account_holder: str(b.account_holder),
      notes: str(b.notes),
      status: "pending",
      admin_note: "",
      created_at: now(),
    };
    return json(await db.put("payout_requests", req));
  }
  if (is("GET", "/payout-requests")) {
    await currentAdmin();
    return json((await db.all("payout_requests")).sort(byDesc("created_at")));
  }
  if ((p = is("PATCH", "/payout-requests/:id"))) {
    await currentAdmin();
    const b = await body();
    const old = await db.get("payout_requests", p.id);
    if (!old) fail(404, "Payout request not found");
    const upd = {};
    if (b.status != null) {
      if (!["pending", "approved", "paid", "rejected"].includes(b.status))
        fail(400, "Invalid status");
      upd.status = b.status;
    }
    if (b.admin_note != null) upd.admin_note = str(b.admin_note);
    return json(await db.put("payout_requests", { ...old, ...upd }));
  }
  if ((p = is("DELETE", "/payout-requests/:id"))) {
    await currentAdmin();
    await db.del("payout_requests", p.id);
    return json({ ok: true });
  }

  // Uploads & Media Streaming
  if (is("POST", "/uploads/image")) {
    await currentAdmin();
    const b = await body();
    const d = str(b.data_url);
    if (!d.startsWith("data:image/")) fail(400, "Not a valid image data URL");
    if (d.length > 8 * 1024 * 1024) fail(413, "Image too large (max ~6MB)");
    return json({ url: d });
  }
  if (is("POST", "/admin/media")) {
    await currentAdmin();
    const saveUploadedAsset = async ({
      id,
      contentType,
      filename,
      base64Data,
      byteLength,
    }) => {
      const isVideo = contentType.startsWith("video/");
      const maxBytes = isVideo ? 18 * 1024 * 1024 : 6 * 1024 * 1024;
      if (byteLength > maxBytes) {
        fail(
          413,
          isVideo
            ? "Video file is too large. Keep short videos under 18 MB."
            : "Image file is too large. Keep images under 6 MB.",
        );
      }
      const ext = MEDIA_MIME_TO_EXT[contentType] || "mp4";
      const cleanId = id || `vid_${uuid().replace(/-/g, "").slice(0, 14)}`;
      if (isNetlifyRuntime()) {
        const { getStore } = await import("@netlify/blobs");
        await getStore({ name: "review-media", consistency: "strong" }).set(
          cleanId,
          Buffer.from(base64Data, "base64"),
        );
      } else {
        const asset = {
          id: cleanId,
          ext,
          filename: str(filename).slice(0, 120) || `${cleanId}.${ext}`,
          content_type: contentType,
          data_base64: base64Data,
          size: byteLength,
          created_at: now(),
        };
        const savedLocal = writeLocalMediaAsset(asset);
        try {
          await db.put("media_assets", asset);
        } catch (dbErr) {
          if (!savedLocal) throw dbErr;
          if (process.env["NODE_ENV"] === "production") {
            console.warn(
              `[media] Persistent DB write failed for ${cleanId}; saved to local disk only (may be lost on redeploy):`,
              dbErr?.message || dbErr,
            );
          }
        }
      }
      return {
        id: cleanId,
        url: `/api/media/${cleanId}.${ext}`,
        content_type: contentType,
        size: byteLength,
      };
    };

    const reqContentType = str(
      request.headers.get("content-type"),
    ).toLowerCase();
    if (reqContentType.includes("multipart/form-data")) {
      let form;
      try {
        form = await request.formData();
      } catch {
        fail(400, "Invalid multipart upload");
      }
      const file = form.get("file");
      if (!file || typeof file.arrayBuffer !== "function") {
        fail(400, "No media file included in upload");
      }
      const normalizedType = normalizeMediaMime(file.type, file.name);
      if (!normalizedType) {
        fail(
          400,
          "Unsupported media format. Upload MP4, WebM, MOV, JPG, PNG, or WebP.",
        );
      }
      const buf = Buffer.from(await file.arrayBuffer());
      if (!buf.length) fail(400, "Uploaded file is empty");
      return json(
        await saveUploadedAsset({
          contentType: normalizedType,
          filename: file.name,
          base64Data: buf.toString("base64"),
          byteLength: buf.length,
        }),
      );
    }

    const b = await body();
    if (b.upload_id) {
      const uploadId = str(b.upload_id);
      const index = Number(b.index);
      const total = Number(b.total);
      const contentType = normalizeMediaMime(b.content_type, b.filename);
      const chunkStr = str(b.chunk);
      if (
        !/^[a-zA-Z0-9_-]{8,64}$/.test(uploadId) ||
        !Number.isInteger(index) ||
        !Number.isInteger(total) ||
        total < 1 ||
        total > 64 ||
        index < 0 ||
        index >= total ||
        !contentType ||
        !chunkStr ||
        !/^[A-Za-z0-9+/=]+$/.test(chunkStr) ||
        chunkStr.length > 2097152
      ) {
        fail(400, "Invalid media upload");
      }
      if (isNetlifyRuntime()) {
        const { getStore } = await import("@netlify/blobs");
        const mediaStore = getStore({
          name: "review-media",
          consistency: "strong",
        });
        await mediaStore.set(`parts/${uploadId}/${index}`, chunkStr);
        if (index < total - 1) return json({ ok: true, index, total });
        const parts = await Promise.all(
          Array.from({ length: total }, (_, part) =>
            mediaStore.get(`parts/${uploadId}/${part}`, { type: "text" }),
          ),
        );
        if (parts.some((part) => !part)) fail(400, "Upload is incomplete");
        const fullBase64 = parts.join("");
        const buffer = Buffer.from(fullBase64, "base64");
        if (buffer.length > 18 * 1024 * 1024) {
          fail(413, "Video file is too large");
        }
        const id = `vid_${uploadId.replace(/-/g, "")}`;
        await mediaStore.set(id, buffer);
        await Promise.all(
          parts.map((_, part) =>
            mediaStore.delete(`parts/${uploadId}/${part}`),
          ),
        );
        const ext = MEDIA_MIME_TO_EXT[contentType] || "mp4";
        return json({
          id,
          url: `/api/media/${id}.${ext}`,
          content_type: contentType,
          size: buffer.length,
        });
      }

      storeMediaChunkLocal(uploadId, index, chunkStr);
      if (index < total - 1) return json({ ok: true, index, total });
      const joinedBase64 = assembleMediaChunksLocal(uploadId, total);
      if (!joinedBase64) fail(400, "Upload is incomplete");
      const buffer = Buffer.from(joinedBase64, "base64");
      const id = `vid_${uploadId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20)}`;
      return json(
        await saveUploadedAsset({
          id,
          contentType,
          filename: b.filename,
          base64Data: joinedBase64,
          byteLength: buffer.length,
        }),
      );
    }

    const dataUrl = str(b.data_url);
    const m = dataUrl.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/i);
    if (!m) {
      fail(
        400,
        "Unsupported media format. Upload MP4, WebM, or MOV short videos.",
      );
    }
    const contentType = normalizeMediaMime(m[1], b.filename);
    if (!contentType) {
      fail(
        400,
        "Unsupported media format. Upload MP4, WebM, or MOV short videos.",
      );
    }
    const base64Data = m[2].replace(/\s+/g, "");
    const byteLength = Buffer.from(base64Data, "base64").length;
    return json(
      await saveUploadedAsset({
        contentType,
        filename: b.filename,
        base64Data,
        byteLength,
      }),
    );
  }
  if (
    (p = is("GET", "/media/:filename")) ||
    (p = is("HEAD", "/media/:filename"))
  ) {
    const assetId = str(p.filename).replace(
      /\.(?:mp4|m4v|webm|mov|jpg|jpeg|png|webp)$/i,
      "",
    );
    const safeAssetId = assetId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 96);
    const diskCacheDir = pathJoin(os.tmpdir(), "indifunded-media-cache");
    const DISK_CACHE_MAX_BYTES = 150 * 1024 * 1024;
    const RAM_CACHE_MAX_ITEM_BYTES = 512 * 1024;
    const RAM_CACHE_MAX_BYTES = 4 * 1024 * 1024;

    const mediaMetaCache =
      globalThis.__indifundedMediaMetaCache ||
      (globalThis.__indifundedMediaMetaCache = new Map());
    const mediaRamCache =
      globalThis.__indifundedMediaBufferCache ||
      (globalThis.__indifundedMediaBufferCache = new Map());

    const ensureDiskCacheDir = () => {
      try {
        if (!fs.existsSync(diskCacheDir)) {
          fs.mkdirSync(diskCacheDir, { recursive: true });
        }
      } catch {
        // ignore mkdir errors
      }
    };

    const pruneDiskCache = () => {
      try {
        const files = fs
          .readdirSync(diskCacheDir)
          .map((name) => {
            const fp = pathJoin(diskCacheDir, name);
            try {
              const st = fs.statSync(fp);
              return { fp, size: st.size, mtimeMs: st.mtimeMs };
            } catch {
              return null;
            }
          })
          .filter(Boolean);
        let total = files.reduce((s, f) => s + f.size, 0);
        if (total <= DISK_CACHE_MAX_BYTES) return;
        files.sort((a, b) => a.mtimeMs - b.mtimeMs);
        for (const f of files) {
          if (total <= DISK_CACHE_MAX_BYTES * 0.8) break;
          try {
            fs.unlinkSync(f.fp);
            total -= f.size;
          } catch {
            // ignore unlink errors
          }
        }
      } catch {
        // ignore prune errors
      }
    };

    const putRamCache = (key, buf) => {
      if (buf.length > RAM_CACHE_MAX_ITEM_BYTES) return;
      let totalBytes = 0;
      for (const v of mediaRamCache.values()) totalBytes += v.length;
      while (
        mediaRamCache.size > 0 &&
        totalBytes + buf.length > RAM_CACHE_MAX_BYTES
      ) {
        const oldestKey = mediaRamCache.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = mediaRamCache.get(oldestKey);
        if (oldest) totalBytes -= oldest.length;
        mediaRamCache.delete(oldestKey);
      }
      mediaRamCache.set(key, buf);
    };

    // Fast path: serve already-cached media metadata + disk/RAM file WITHOUT hitting Supabase!
    let meta = mediaMetaCache.get(safeAssetId);
    if (meta && !fs.existsSync(meta.filePath) && !mediaRamCache.has(meta.key)) {
      mediaMetaCache.delete(safeAssetId);
      meta = null;
    }

    if (!meta) {
      let asset = null;
      try {
        asset = await db.get("media_assets", assetId);
      } catch {
        asset = null;
      }
      if (!asset) {
        asset = readLocalMediaAsset(assetId);
      }
      if (!asset && isNetlifyRuntime()) {
        const { getStore } = await import("@netlify/blobs");
        const blob = await getStore({
          name: "review-media",
          consistency: "strong",
        }).get(assetId, { type: "arrayBuffer" });
        if (blob) {
          const ext = str(p.filename).split(".").pop()?.toLowerCase() || "mp4";
          asset = {
            data_base64: Buffer.from(blob).toString("base64"),
            content_type: MEDIA_EXT_TO_MIME[ext] || "video/mp4",
          };
        }
      }
      if (!asset || !asset.data_base64) fail(404, "Media not found");

      const rawMime =
        normalizeMediaMime(asset.content_type, p.filename) || "video/mp4";
      // Chrome/Android mobile often refuse video/quicktime even for H.264/AAC .mov clips
      const mime = rawMime === "video/quicktime" ? "video/mp4" : rawMime;
      const key = `${safeAssetId}-${asset.data_base64.length}`;
      const filePath = pathJoin(diskCacheDir, `${key}.bin`);
      let total = 0;

      if (fs.existsSync(filePath)) {
        try {
          total = fs.statSync(filePath).size;
        } catch {
          total = 0;
        }
      }

      if (!total) {
        const buf = Buffer.from(asset.data_base64, "base64");
        total = buf.length;
        if (total <= RAM_CACHE_MAX_ITEM_BYTES) {
          putRamCache(key, buf);
        }
        try {
          ensureDiskCacheDir();
          const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
          fs.writeFileSync(tmpPath, buf);
          fs.renameSync(tmpPath, filePath);
          pruneDiskCache();
        } catch {
          // If disk write fails, keep buffer in RAM cache for this request fallback
          if (!mediaRamCache.has(key)) putRamCache(key, buf);
          if (!fs.existsSync(filePath)) {
            const fallbackHeaders = {
              "content-type": mime,
              "accept-ranges": "bytes",
              "content-length": String(total),
              "cache-control": "public, max-age=31536000, immutable",
              "access-control-allow-origin": "*",
              "cross-origin-resource-policy": "cross-origin",
              etag: `W/"${key}"`,
            };
            if (method === "HEAD") {
              return new Response(null, {
                status: 200,
                headers: fallbackHeaders,
              });
            }
            const range = request.headers.get("range");
            if (range && total > 0) {
              const m = range.match(/bytes=(\d+)-(\d*)/);
              if (m) {
                const start = Math.min(total - 1, Number(m[1]) || 0);
                const maxChunk = 1024 * 1024;
                const end = Math.min(
                  total - 1,
                  start + maxChunk - 1,
                  m[2] ? Number(m[2]) : total - 1,
                );
                const chunk = buf.subarray(start, end + 1);
                return new Response(chunk, {
                  status: 206,
                  headers: {
                    ...fallbackHeaders,
                    "content-range": `bytes ${start}-${end}/${total}`,
                    "content-length": String(chunk.length),
                  },
                });
              }
            }
            return new Response(buf, { status: 200, headers: fallbackHeaders });
          }
        }
      }

      meta = { key, filePath, total, mime };
      if (mediaMetaCache.size >= 120) {
        const oldest = mediaMetaCache.keys().next().value;
        if (oldest !== undefined) mediaMetaCache.delete(oldest);
      }
      mediaMetaCache.set(safeAssetId, meta);
    }

    const { key, filePath, total, mime } = meta;
    const etag = `W/"${key}"`;
    const baseHeaders = {
      "content-type": mime,
      "accept-ranges": "bytes",
      "cache-control": "public, max-age=31536000, immutable",
      "access-control-allow-origin": "*",
      "cross-origin-resource-policy": "cross-origin",
      etag,
    };

    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers: baseHeaders });
    }
    if (method === "HEAD") {
      return new Response(null, {
        status: 200,
        headers: { ...baseHeaders, "content-length": String(total) },
      });
    }

    const ramBuf = mediaRamCache.get(key);
    const range = request.headers.get("range");
    if (range && total > 0) {
      const m = range.match(/bytes=(\d+)-(\d*)/);
      if (m) {
        const start = Math.min(total - 1, Number(m[1]) || 0);
        // 1 MB chunks deliver moov + opening frames in a single round-trip
        const maxChunk = 1024 * 1024;
        const end = Math.min(
          total - 1,
          start + maxChunk - 1,
          m[2] ? Number(m[2]) : total - 1,
        );
        const chunkLen = end - start + 1;
        const rangeHeaders = {
          ...baseHeaders,
          "content-range": `bytes ${start}-${end}/${total}`,
          "content-length": String(chunkLen),
        };
        if (ramBuf) {
          return new Response(ramBuf.subarray(start, end + 1), {
            status: 206,
            headers: rangeHeaders,
          });
        }
        const stream = Readable.toWeb(
          fs.createReadStream(filePath, { start, end }),
        );
        return new Response(stream, { status: 206, headers: rangeHeaders });
      }
    }

    if (ramBuf) {
      return new Response(ramBuf, {
        status: 200,
        headers: { ...baseHeaders, "content-length": String(total) },
      });
    }
    const stream = Readable.toWeb(fs.createReadStream(filePath));
    return new Response(stream, {
      status: 200,
      headers: { ...baseHeaders, "content-length": String(total) },
    });
  }

  // Admin Business Email (Gmail / Titan / Custom SMTP)
  const buildEmailDraft = (b, old, EMAIL_PROVIDERS, normalizeSmtpPassword) => {
    const provider = EMAIL_PROVIDERS[str(b.provider)]
      ? str(b.provider)
      : old.provider || "gmail";
    const preset = EMAIL_PROVIDERS[provider] || EMAIL_PROVIDERS.gmail;
    const port =
      int(b.smtp_port, old.smtp_port || preset.smtp_port || 465) || 465;
    const smtpSecure =
      port === 465
        ? true
        : port === 587
          ? false
          : b.smtp_secure !== undefined
            ? Boolean(b.smtp_secure)
            : old.smtp_secure !== undefined
              ? Boolean(old.smtp_secure)
              : true;
    const hasIncomingUser = b.smtp_user !== undefined;
    const smtpUser = hasIncomingUser
      ? str(b.smtp_user).trim()
      : str(old.smtp_user).trim();
    const userChanged =
      hasIncomingUser && smtpUser !== str(old.smtp_user).trim();
    const rawFrom =
      b.from_email !== undefined
        ? str(b.from_email).trim()
        : userChanged
          ? ""
          : str(old.from_email).trim();
    const fromEmail = rawFrom || smtpUser;
    const rawReplyTo =
      b.reply_to !== undefined
        ? str(b.reply_to).trim()
        : userChanged
          ? ""
          : str(old.reply_to).trim();
    const replyTo = rawReplyTo || fromEmail;
    const isHttps = provider === "resend" || provider === "brevo";
    const isAuto = provider === "indifunded_default";
    const resolvedHost = isAuto
      ? preset.smtp_host
      : isHttps
        ? preset.smtp_host
        : str(b.smtp_host).trim() ||
          (provider !== old.provider && preset.smtp_host
            ? preset.smtp_host
            : "") ||
          old.smtp_host ||
          preset.smtp_host ||
          "smtp.gmail.com";
    const resolvedPort = isAuto || isHttps ? 443 : port;
    const resolvedSecure = isAuto || isHttps ? true : smtpSecure;
    const resolvedUser = isHttps ? smtpUser || fromEmail : smtpUser;
    return {
      provider,
      preset,
      draft: {
        ...old,
        provider,
        smtp_host: resolvedHost,
        smtp_port: resolvedPort,
        smtp_secure: resolvedSecure,
        smtp_user: resolvedUser,
        smtp_password: normalizeSmtpPassword(
          provider,
          str(b.smtp_password) || str(old.smtp_password),
        ),
        from_name: str(b.from_name).trim() || old.from_name || "IndiFunded",
        from_email: fromEmail || resolvedUser,
        reply_to: replyTo || fromEmail || resolvedUser,
        welcome_subject: str(b.welcome_subject).trim() || old.welcome_subject,
        welcome_body: str(b.welcome_body) || old.welcome_body,
        login_welcome_subject:
          str(b.login_welcome_subject).trim() || old.login_welcome_subject,
        login_welcome_body: str(b.login_welcome_body) || old.login_welcome_body,
      },
    };
  };

  if (is("GET", "/admin/email")) {
    await currentAdmin();
    const { sanitizeEmailConfigForAdmin } = await import("./mailer");
    const stored = await db.get("settings", "email_config");
    return json(sanitizeEmailConfigForAdmin(stored));
  }
  if (is("PUT", "/admin/email")) {
    await currentAdmin();
    const b = await body();
    const {
      DEFAULT_EMAIL_CONFIG,
      EMAIL_PROVIDERS,
      isHttpsApiProvider,
      normalizeSmtpPassword,
      resolveEmailConfig,
      sanitizeEmailConfigForAdmin,
    } = await import("./mailer");
    const old = resolveEmailConfig(await db.get("settings", "email_config"));
    const provider = EMAIL_PROVIDERS[str(b.provider)]
      ? str(b.provider)
      : old.provider || "gmail";
    const preset = EMAIL_PROVIDERS[provider] || EMAIL_PROVIDERS.gmail;
    const isHttps = isHttpsApiProvider(provider);
    const isAuto = provider === "indifunded_default";
    const port =
      isHttps || isAuto
        ? 443
        : int(b.smtp_port, preset.smtp_port || 465) || preset.smtp_port || 465;
    const rawPass = str(b.smtp_password);
    const nextPassword =
      rawPass !== ""
        ? normalizeSmtpPassword(provider, rawPass)
        : b.clear_password
          ? ""
          : normalizeSmtpPassword(provider, old.smtp_password);
    const nextFromEmail =
      str(b.from_email).trim() ||
      str(b.smtp_user).trim() ||
      (isAuto ? "support@indifunded.com" : "");
    const nextUser = isHttps
      ? str(b.smtp_user).trim() || nextFromEmail
      : str(b.smtp_user).trim();
    const smtpSecure =
      isHttps || isAuto
        ? true
        : port === 465
          ? true
          : port === 587
            ? false
            : b.smtp_secure !== undefined
              ? Boolean(b.smtp_secure)
              : true;
    const passwordCleared =
      rawPass !== ""
        ? false
        : b.clear_password
          ? true
          : Boolean(old.password_cleared && !nextPassword);
    const next = {
      ...DEFAULT_EMAIL_CONFIG,
      ...old,
      id: "email_config",
      provider,
      smtp_host:
        isHttps || isAuto
          ? preset.smtp_host
          : str(b.smtp_host).trim() || preset.smtp_host || "smtp.gmail.com",
      smtp_port: port,
      smtp_secure: smtpSecure,
      smtp_user: nextUser,
      smtp_password: nextPassword,
      password_cleared: passwordCleared,
      from_name: str(b.from_name).trim() || "IndiFunded",
      from_email: nextFromEmail || nextUser || "support@indifunded.com",
      reply_to:
        str(b.reply_to).trim() ||
        nextFromEmail ||
        nextUser ||
        "support@indifunded.com",
      welcome_enabled: bool(b.welcome_enabled, true),
      welcome_subject:
        str(b.welcome_subject).trim() || DEFAULT_EMAIL_CONFIG.welcome_subject,
      welcome_body: str(b.welcome_body) || DEFAULT_EMAIL_CONFIG.welcome_body,
      login_welcome_enabled: bool(b.login_welcome_enabled, true),
      login_welcome_subject:
        str(b.login_welcome_subject).trim() ||
        DEFAULT_EMAIL_CONFIG.login_welcome_subject,
      login_welcome_body:
        str(b.login_welcome_body) || DEFAULT_EMAIL_CONFIG.login_welcome_body,
      updated_at: now(),
    };
    await db.put("settings", next);
    return json(sanitizeEmailConfigForAdmin(next));
  }
  if (is("POST", "/admin/email/test")) {
    await currentAdmin();
    const b = await body();
    const to = requireEmail(b.to, "recipient email");
    const templateType = ["welcome", "login", "test"].includes(
      str(b.template_type),
    )
      ? str(b.template_type)
      : "test";
    const {
      EMAIL_PROVIDERS,
      normalizeSmtpPassword,
      resolveEmailConfig,
      sendTestEmail,
    } = await import("./mailer");
    const old = resolveEmailConfig(await db.get("settings", "email_config"));
    const { provider, draft } = buildEmailDraft(
      b,
      old,
      EMAIL_PROVIDERS,
      normalizeSmtpPassword,
    );
    try {
      const info = await sendTestEmail({
        to,
        name: str(b.name).trim(),
        config: draft,
        origin: url.origin,
        templateType,
      });
      await appendEmailLog({
        trigger: templateType === "test" ? "test" : `test_${templateType}`,
        from: info.from || draft.from_email || draft.smtp_user,
        to,
        subject:
          info.subject ||
          `IndiFunded ${EMAIL_PROVIDERS[provider]?.label || "Email"} — Automated Welcome Test Passed`,
        provider,
        status: "sent",
        message_id: info.messageId || "",
        accepted: info.accepted || [to],
      });
      return json({
        ok: true,
        messageId: info.messageId,
        accepted: info.accepted || [to],
        from: info.from || draft.from_email || draft.smtp_user,
        response: info.response || "",
        provider,
        port_used: info.portUsed,
      });
    } catch (err) {
      await appendEmailLog({
        trigger: templateType === "test" ? "test" : `test_${templateType}`,
        from: draft.from_email || draft.smtp_user,
        to,
        subject: "SMTP Test",
        provider,
        status: "failed",
        error: err?.message || "SMTP connection failed",
      });
      fail(400, err?.message || "SMTP connection failed");
    }
  }
  if (is("POST", "/admin/email/send")) {
    await currentAdmin();
    const b = await body();
    const subject = str(b.subject).trim();
    const message = str(b.message).trim();
    if (!subject) fail(422, "Email subject is required");
    if (!message) fail(422, "Email message is required");

    const {
      EMAIL_PROVIDERS,
      hasEmailCredentials,
      normalizeSmtpPassword,
      resolveEmailConfig,
      sendDirectAdminEmail,
    } = await import("./mailer");
    const old = resolveEmailConfig(await db.get("settings", "email_config"));
    const { provider, draft } = buildEmailDraft(
      b,
      old,
      EMAIL_PROVIDERS,
      normalizeSmtpPassword,
    );
    if (!hasEmailCredentials(draft)) {
      fail(
        400,
        "Email provider credentials are required. Enter and save your SMTP App Password or Resend/Brevo API key first.",
      );
    }

    const audience = str(b.audience).trim();
    const rawTargets = [];
    if (audience === "all_traders") {
      const users = await db.all("users");
      for (const u of users) {
        if (u?.role !== "admin" && isEmail(u?.email)) {
          rawTargets.push({
            email: str(u.email).trim().toLowerCase(),
            name: str(u.name).trim(),
          });
        }
      }
    } else if (Array.isArray(b.recipients) && b.recipients.length > 0) {
      for (const r of b.recipients) {
        const em = typeof r === "string" ? r : r?.email;
        if (isEmail(em)) {
          rawTargets.push({
            email: str(em).trim().toLowerCase(),
            name: typeof r === "object" ? str(r?.name).trim() : "",
          });
        }
      }
    } else {
      const parts = str(b.to)
        .split(/[\s,;]+/)
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean);
      for (const em of parts) {
        if (!isEmail(em)) fail(422, `Invalid recipient email: ${em}`);
        rawTargets.push({ email: em, name: str(b.name).trim() });
      }
    }

    const seen = new Set();
    const targets = rawTargets.filter((t) => {
      if (!t.email || seen.has(t.email)) return false;
      seen.add(t.email);
      return true;
    });
    if (targets.length === 0) {
      fail(422, "Enter at least one valid recipient email address");
    }

    const ctaLabel = str(b.cta_label).trim();
    const ctaUrl = str(b.cta_url).trim();
    const sentList = [];
    const failedList = [];

    for (const target of targets.slice(0, 100)) {
      const res = await sendDirectAdminEmail({
        to: target.email,
        name: target.name || target.email.split("@")[0],
        subject,
        message,
        ctaLabel,
        ctaUrl,
        config: draft,
        origin: url.origin,
      });
      await appendEmailLog({
        trigger:
          audience === "all_traders" ? "admin_broadcast" : "admin_direct",
        from: res.from || draft.from_email || draft.smtp_user,
        to: target.email,
        subject: res.subject || subject,
        provider,
        status: res.sent ? "sent" : "failed",
        message_id: res.messageId || "",
        accepted: res.accepted || [],
        error: res.sent ? "" : res.reason || "Failed to send email",
      });
      if (res.sent) {
        sentList.push({
          email: target.email,
          messageId: res.messageId || "",
          from: res.from || draft.from_email || draft.smtp_user,
          portUsed: res.portUsed,
        });
      } else {
        failedList.push({
          email: target.email,
          error: res.reason || "Failed to send",
        });
      }
    }

    if (sentList.length === 0) {
      fail(400, failedList[0]?.error || "Could not send email");
    }

    return json({
      ok: true,
      sent_count: sentList.length,
      failed_count: failedList.length,
      accepted: sentList.map((s) => s.email),
      failures: failedList,
      from: sentList[0].from,
      messageId: sentList[0].messageId,
      provider,
      port_used: sentList[0].portUsed,
    });
  }
  if (is("GET", "/admin/email/logs")) {
    await currentAdmin();
    const logDoc = await db.get("settings", "email_logs");
    return json({ items: Array.isArray(logDoc?.items) ? logDoc.items : [] });
  }

  // Settings (strip any secret fields from public payload)
  const stripSecrets = (doc) => {
    const merged = doc
      ? mergeSettings(DEFAULT_SETTINGS, doc)
      : DEFAULT_SETTINGS;
    const { email_config: _ec, smtp_password: _sp, ...safe } = merged;
    return safe;
  };
  if (is("GET", "/settings")) {
    const doc = await db.get("settings", "site");
    return json(stripSecrets(doc), 200, {
      "x-settings-saved": doc ? "true" : "false",
    });
  }
  if (is("PUT", "/settings")) {
    await currentAdmin();
    const b = await body();
    delete b._id;
    delete b.email_config;
    delete b.smtp_password;
    if (b.contact && typeof b.contact === "object" && "upi_id" in b.contact) {
      b.contact = {
        ...b.contact,
        upi_id: str(b.contact.upi_id).trim(),
      };
    }
    if (
      b.trust &&
      typeof b.trust === "object" &&
      Array.isArray(b.trust.payout_proofs)
    ) {
      b.trust = {
        ...b.trust,
        payout_proofs: b.trust.payout_proofs
          .filter((item) => item && typeof item === "object")
          .slice(0, 250)
          .map((item) => ({
            ...item,
            utr_last4: utrLast4(item.utr_last4 ?? item.utr ?? ""),
            sample: false,
          })),
      };
    }
    const old = (await db.get("settings", "site")) || {};
    const next = {
      ...mergeSettings(old, b),
      id: "site",
      updated_at: now(),
    };
    await db.put("settings", next);
    clearServerDbCache("settings");
    if (b.evaluation_risk && typeof b.evaluation_risk === "object") {
      const er = { ...DEFAULT_SETTINGS.evaluation_risk, ...b.evaluation_risk };
      const allAccts = await db.all("trader_accounts");
      for (const acct of allAccts) {
        if (!isClassicProduct(acct) || acct.custom_rules_override) continue;
        await db.put("trader_accounts", {
          ...acct,
          profit_target_pct: num(er.profit_target_pct, 8),
          max_loss_limit: num(er.max_loss_limit, 20),
          daily_loss_limit_pct: num(er.daily_loss_limit_pct, 5),
          min_trading_days: int(er.min_trading_days, 10),
          total_trading_days: int(er.total_trading_days, 30),
          trades_per_day: int(er.trades_per_day, 5),
          profit_accuracy_pct: num(er.profit_accuracy_pct, 70),
          profit_split: int(er.profit_split, 70),
          consistency_rule_pct: normalizeConsistencyRulePct(
            er.consistency_rule_pct,
            100,
          ),
          updated_at: now(),
        });
      }
    }
    bumpSync("settings");
    return json(stripSecrets(next), 200, { "x-settings-saved": "true" });
  }
  if (is("DELETE", "/settings")) {
    await currentAdmin();
    await db.delAll("settings");
    clearServerDbCache("settings");
    bumpSync("settings");
    return json({ ok: true });
  }

  // ===== Admin AI Site Editor (OpenAI A-to-Z CMS) =====
  if (is("POST", "/admin/ai-edit")) {
    await currentAdmin();
    const b = await body();
    const { generateAiSiteEdit, collectSettingsDiffs, AiEditorError } =
      await import("./ai-site-editor");
    const currentSettings = stripSecrets(await db.get("settings", "site"));
    const [plans, blogs, coupons] = await Promise.all([
      db.all("plans"),
      db.all("blogs"),
      db.all("coupons"),
    ]);
    try {
      const editPlan = await generateAiSiteEdit({
        prompt: str(b.prompt),
        history: Array.isArray(b.history) ? b.history : [],
        currentSettings,
        plans,
        blogs,
        coupons,
      });
      const diffs = collectSettingsDiffs(
        currentSettings,
        editPlan.settings_patch || {},
      );
      return json({
        ...editPlan,
        diffs,
      });
    } catch (err) {
      if (err instanceof AiEditorError) fail(err.status, err.message);
      throw err;
    }
  }

  if (is("POST", "/admin/ai-apply")) {
    await currentAdmin();
    const b = await body();
    const {
      deepMergeObjects,
      applyPayoutProofActions,
      sanitizePayoutProofArray,
    } = await import("./ai-site-editor");

    const oldStored = (await db.get("settings", "site")) || {};
    const prevSnapshot = stripSecrets(oldStored);
    const plansPrev = await db.all("plans");
    const blogsPrev = await db.all("blogs");
    const couponsPrev = await db.all("coupons");

    const revId = `rev-${Date.now().toString(36)}`;
    await db.put("ai_revisions", {
      id: revId,
      label: str(b.label || "AI Site Update").slice(0, 140),
      settings_snapshot: prevSnapshot,
      plans_snapshot: plansPrev,
      blogs_snapshot: blogsPrev,
      coupons_snapshot: couponsPrev,
      created_at: now(),
    });
    const allRevs = (await db.all("ai_revisions")).sort(byDesc("created_at"));
    for (const stale of allRevs.slice(12)) {
      await db.del("ai_revisions", stale.id);
    }

    const patch =
      b.settings_patch &&
      typeof b.settings_patch === "object" &&
      !Array.isArray(b.settings_patch)
        ? { ...b.settings_patch }
        : {};
    delete patch._id;
    delete patch.id;
    delete patch.email_config;
    delete patch.smtp_password;

    if (
      patch.trust &&
      typeof patch.trust === "object" &&
      !Array.isArray(patch.trust)
    ) {
      const trustPatch = { ...patch.trust };
      if (Array.isArray(trustPatch.payout_proofs)) {
        trustPatch.payout_proofs = sanitizePayoutProofArray(
          trustPatch.payout_proofs,
        );
      }
      if ("hide_sample_payouts" in trustPatch) {
        trustPatch.hide_sample_payouts = Boolean(
          trustPatch.hide_sample_payouts,
        );
      }
      patch.trust = trustPatch;
    }

    const mergedSettings = {
      ...deepMergeObjects(prevSnapshot, patch),
      id: "site",
      updated_at: now(),
    };

    const payoutActions = Array.isArray(b.payout_proof_actions)
      ? b.payout_proof_actions
      : [];
    let payoutProofCount = 0;
    if (payoutActions.length > 0) {
      const baseTrust =
        mergedSettings.trust && typeof mergedSettings.trust === "object"
          ? mergedSettings.trust
          : {};
      const appliedProofs = applyPayoutProofActions(
        baseTrust.payout_proofs,
        payoutActions,
      );
      mergedSettings.trust = {
        ...baseTrust,
        payout_proofs: appliedProofs.proofs,
      };
      payoutProofCount = appliedProofs.count;
    }

    await db.put("settings", mergedSettings);
    clearServerDbCache("settings");

    if (patch.evaluation_risk && typeof patch.evaluation_risk === "object") {
      const er = {
        ...DEFAULT_SETTINGS.evaluation_risk,
        ...mergedSettings.evaluation_risk,
      };
      const allAccts = await db.all("trader_accounts");
      for (const acct of allAccts) {
        if (!isClassicProduct(acct) || acct.custom_rules_override) continue;
        await db.put("trader_accounts", {
          ...acct,
          profit_target_pct: num(er.profit_target_pct, 8),
          max_loss_limit: num(er.max_loss_limit, 20),
          daily_loss_limit_pct: num(er.daily_loss_limit_pct, 5),
          min_trading_days: int(er.min_trading_days, 10),
          total_trading_days: int(er.total_trading_days, 30),
          trades_per_day: int(er.trades_per_day, 5),
          profit_accuracy_pct: num(er.profit_accuracy_pct, 70),
          profit_split: int(er.profit_split, 70),
          consistency_rule_pct: normalizeConsistencyRulePct(
            er.consistency_rule_pct,
            100,
          ),
          updated_at: now(),
        });
      }
    }

    const appliedSummary = {
      settings: Object.keys(patch).length > 0,
      plans: 0,
      blogs: 0,
      coupons: 0,
      payout_proofs: payoutProofCount,
    };

    for (const act of Array.isArray(b.plan_actions) ? b.plan_actions : []) {
      const d = act.data || {};
      if (act.action === "delete" && act.id) {
        await db.del("plans", act.id);
        appliedSummary.plans++;
      } else if (act.action === "update" && act.id) {
        const cur = await db.get("plans", act.id);
        if (cur) {
          await db.put("plans", { ...cur, ...d, id: cur.id });
          appliedSummary.plans++;
        }
      } else if (act.action === "create") {
        const id = d.id || `plan-${uuid().slice(0, 8)}`;
        await db.put("plans", {
          id,
          name: str(d.name || "Custom Plan"),
          account_size: num(d.account_size, 100000),
          challenge_fee: num(d.challenge_fee, 4999),
          original_price:
            d.original_price != null ? num(d.original_price) : null,
          profit_target_points: int(d.profit_target_points, 650),
          profit_share: int(d.profit_share, 70),
          max_loss_limit: num(d.max_loss_limit, 20),
          min_trading_days: int(d.min_trading_days, 10),
          total_trading_days: int(d.total_trading_days, 15),
          trades_per_day: int(d.trades_per_day, 5),
          description: str(d.description || ""),
          features: Array.isArray(d.features) ? d.features : [],
          popular: Boolean(d.popular),
          order: int(d.order, 10),
          created_at: now(),
        });
        appliedSummary.plans++;
      }
    }

    for (const act of Array.isArray(b.blog_actions) ? b.blog_actions : []) {
      const d = act.data || {};
      if (act.action === "delete" && act.id) {
        await db.del("blogs", act.id);
        appliedSummary.blogs++;
      } else if (act.action === "update" && act.id) {
        const cur = await db.get("blogs", act.id);
        if (cur) {
          await db.put("blogs", { ...cur, ...d, id: cur.id });
          appliedSummary.blogs++;
        }
      } else if (act.action === "create") {
        const title = str(d.title || "Untitled Article");
        const slug =
          str(d.slug) ||
          title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/(^-|-$)/g, "");
        await db.put("blogs", {
          id: `blog-${uuid().slice(0, 8)}`,
          slug,
          title,
          excerpt: str(d.excerpt || ""),
          content: str(d.content || ""),
          cover_image: str(d.cover_image || ""),
          author: str(d.author || "IndiFunded Team"),
          published: d.published !== false,
          created_at: now(),
        });
        appliedSummary.blogs++;
      }
    }

    for (const act of Array.isArray(b.coupon_actions) ? b.coupon_actions : []) {
      const d = act.data || {};
      if (act.action === "delete" && act.id) {
        await db.del("coupons", act.id);
        appliedSummary.coupons++;
      } else if (act.action === "update" && act.id) {
        const cur = await db.get("coupons", act.id);
        if (cur) {
          await db.put("coupons", {
            ...cur,
            ...d,
            code: d.code ? str(d.code).trim().toUpperCase() : cur.code,
            id: cur.id,
          });
          appliedSummary.coupons++;
        }
      } else if (act.action === "create") {
        const code = str(d.code || "PROMO10")
          .trim()
          .toUpperCase();
        await db.put("coupons", {
          id: `coupon-${code.toLowerCase()}-${uuid().slice(0, 4)}`,
          code,
          discount_percent: num(d.discount_percent, 10),
          active: d.active !== false,
          description: str(
            d.description ||
              `${num(d.discount_percent, 10)}% promotional discount`,
          ),
          max_uses: d.max_uses != null ? int(d.max_uses) : null,
          used_count: 0,
          expires_at: d.expires_at || null,
          created_at: now(),
        });
        appliedSummary.coupons++;
      }
    }

    bumpSync("all");
    return json({
      ok: true,
      revision_id: revId,
      applied: appliedSummary,
      settings: stripSecrets(mergedSettings),
    });
  }

  if (is("GET", "/admin/ai-revisions")) {
    await currentAdmin();
    const list = (await db.all("ai_revisions"))
      .sort(byDesc("created_at"))
      .map((r) => ({ id: r.id, label: r.label, created_at: r.created_at }));
    return json(list);
  }

  if ((p = is("POST", "/admin/ai-rollback/:id"))) {
    await currentAdmin();
    const rev = await db.get("ai_revisions", p.id);
    if (!rev) fail(404, "Revision not found");
    if (rev.settings_snapshot) {
      await db.put("settings", { ...rev.settings_snapshot, id: "site" });
      clearServerDbCache("settings");
      if (rev.settings_snapshot.evaluation_risk) {
        const er = {
          ...DEFAULT_SETTINGS.evaluation_risk,
          ...rev.settings_snapshot.evaluation_risk,
        };
        for (const acct of await db.all("trader_accounts")) {
          if (!isClassicProduct(acct) || acct.custom_rules_override) continue;
          await db.put("trader_accounts", {
            ...acct,
            profit_target_pct: num(er.profit_target_pct, 8),
            max_loss_limit: num(er.max_loss_limit, 20),
            daily_loss_limit_pct: num(er.daily_loss_limit_pct, 5),
            min_trading_days: int(er.min_trading_days, 10),
            total_trading_days: int(er.total_trading_days, 30),
            trades_per_day: int(er.trades_per_day, 5),
            profit_accuracy_pct: num(er.profit_accuracy_pct, 70),
            profit_split: int(er.profit_split, 70),
            consistency_rule_pct: normalizeConsistencyRulePct(
              er.consistency_rule_pct,
              100,
            ),
            updated_at: now(),
          });
        }
      }
    }
    if (Array.isArray(rev.plans_snapshot)) {
      await db.delAll("plans");
      for (const item of rev.plans_snapshot) await db.put("plans", item);
    }
    if (Array.isArray(rev.blogs_snapshot)) {
      await db.delAll("blogs");
      for (const item of rev.blogs_snapshot) await db.put("blogs", item);
    }
    if (Array.isArray(rev.coupons_snapshot)) {
      await db.delAll("coupons");
      for (const item of rev.coupons_snapshot) await db.put("coupons", item);
    }
    bumpSync("all");
    return json({ ok: true, restored: rev.id });
  }

  // ===== Orders / pricing =====
  const BUILTIN_COUPONS = {
    FIRST10: {
      code: "FIRST10",
      discount_percent: 10,
      active: true,
      once_per_trader: true,
      description: "10% off 2-Step Challenge (₹1L–₹10L) · once per trader",
    },
  };
  const lookupCouponDoc = async (code) => {
    const up = str(code).trim().toUpperCase();
    const dbCoupon = await db.findOne("coupons", (x) => x.code === up);
    if (dbCoupon) return dbCoupon;
    return BUILTIN_COUPONS[up] || null;
  };
  const checkCouponOncePerTrader = async (c, customerEmail) => {
    if (!c?.once_per_trader || !customerEmail) return true;
    const em = str(customerEmail).trim().toLowerCase();
    const usedOrder = await db.findOne(
      "orders",
      (o) =>
        str(o.customer_email).toLowerCase() === em &&
        str(o.coupon_code).toUpperCase() === str(c.code).toUpperCase() &&
        !["failed", "cancelled", "refunded"].includes(
          str(o.status).toLowerCase(),
        ),
    );
    return !usedOrder;
  };
  const computePricing = async (
    plan,
    couponCode,
    referralCode,
    customerEmail = "",
    strictCoupon = false,
  ) => {
    const base = num(plan.challenge_fee);
    let final = base;
    let discount = 0;
    let ccode = null;
    if (couponCode) {
      if (plan.coupon_eligible === false) {
        fail(400, "Discount codes cannot be applied to the flat launch price.");
      }
      const up = str(couponCode).trim().toUpperCase();
      const c = await lookupCouponDoc(up);
      if (strictCoupon && !couponUsable(c)) {
        fail(400, "Invalid or expired coupon code");
      }
      const isOnceOk = await checkCouponOncePerTrader(c, customerEmail);
      if (strictCoupon && !isOnceOk) {
        fail(400, "You have already used this coupon code");
      }
      if (couponUsable(c) && isOnceOk) {
        const discountableBase =
          plan.discountable_fee != null
            ? Math.max(0, num(plan.discountable_fee))
            : base;
        discount = Math.round(discountableBase * num(c.discount_percent)) / 100;
        final = Math.max(0, Math.round(base - discount));
        discount = Math.max(0, Math.round(base - final));
        ccode = up;
        if (c.id) {
          await db.put("coupons", {
            ...c,
            used_count: (c.used_count || 0) + 1,
          });
        }
      }
    }
    let rcode = null;
    if (referralCode) {
      const rc = str(referralCode).trim().toUpperCase();
      const r = await db.findOne("referrals", (x) => x.code === rc);
      if (r) {
        rcode = rc;
        await db.put("referrals", {
          ...r,
          referrals_count: (r.referrals_count || 0) + 1,
          earnings: (r.earnings || 0) + Math.trunc(final * 0.05),
        });
      }
    }
    return { base, final, discount, ccode, rcode };
  };
  const orderCustomer = (b) => {
    if (!str(b.customer_name) || !str(b.customer_phone))
      fail(422, "Name and phone are required");
    return {
      customer_name: str(b.customer_name),
      customer_email: requireEmail(b.customer_email, "customer_email"),
      customer_phone: str(b.customer_phone),
      notes: str(b.notes),
    };
  };

  // ===== Funding Products (Instant Funding & 1-Step Challenge) =====
  if (is("GET", "/funding-products")) {
    return publicJson(request, await getFundingProductsConfig());
  }
  if (is("GET", "/admin/funding-products")) {
    await currentAdmin();
    return json(await getFundingProductsConfig());
  }
  if (is("PUT", "/admin/funding-products")) {
    await currentAdmin();
    const b = await body();
    const current = await getFundingProductsConfig();
    const merged = normalizeFundingProductsConfig({
      ...current,
      ...b,
      instant_funding: {
        ...current.instant_funding,
        ...(b.instant_funding || {}),
      },
      one_step: {
        ...current.one_step,
        ...(b.one_step || {}),
      },
      two_step: {
        ...current.two_step,
        ...(b.two_step || {}),
      },
      updated_at: now(),
    });
    await db.put("settings", merged);
    const instantConsistencyChanged =
      b.instant_funding &&
      Object.prototype.hasOwnProperty.call(
        b.instant_funding,
        "consistency_rule_pct",
      );
    const oneStepConsistencyChanged =
      b.one_step &&
      Object.prototype.hasOwnProperty.call(b.one_step, "consistency_rule_pct");
    const twoStepConsistencyChanged =
      b.two_step &&
      Object.prototype.hasOwnProperty.call(b.two_step, "consistency_rule_pct");
    if (
      instantConsistencyChanged ||
      oneStepConsistencyChanged ||
      twoStepConsistencyChanged
    ) {
      const allAccts = await db.all("trader_accounts");
      for (const acct of allAccts) {
        if (
          ["Failed", "Passed"].includes(String(acct.status || "")) ||
          acct.custom_rules_override
        ) {
          continue;
        }
        const pType = getAccountProductType(acct);
        if (instantConsistencyChanged && pType === PRODUCT_TYPES.INSTANT) {
          await db.put("trader_accounts", {
            ...acct,
            consistency_rule_pct: merged.instant_funding.consistency_rule_pct,
            updated_at: now(),
          });
        } else if (
          oneStepConsistencyChanged &&
          (pType === PRODUCT_TYPES.ONE_STEP ||
            pType === PRODUCT_TYPES.ONE_STEP_FUNDED)
        ) {
          await db.put("trader_accounts", {
            ...acct,
            consistency_rule_pct: merged.one_step.consistency_rule_pct,
            updated_at: now(),
          });
        } else if (
          twoStepConsistencyChanged &&
          (pType === PRODUCT_TYPES.TWO_STEP ||
            pType === PRODUCT_TYPES.TWO_STEP_PHASE2 ||
            pType === PRODUCT_TYPES.TWO_STEP_FUNDED)
        ) {
          await db.put("trader_accounts", {
            ...acct,
            consistency_rule_pct: merged.two_step.consistency_rule_pct,
            updated_at: now(),
          });
        }
      }
    }
    bumpSync("funding_products");
    return json(merged);
  }
  if (is("GET", "/admin/funding-accounts")) {
    await currentAdmin();
    const [users, accounts, breaches, events, positions] = await Promise.all([
      db.all("users"),
      db.all("trader_accounts"),
      db.all("risk_breaches"),
      db.all("risk_events"),
      db.all("virtual_positions"),
    ]);
    const er = await getEvalRiskSettings();
    const byId = new Map(users.map((u) => [u.id, u]));
    const byEmail = new Map(users.map((u) => [str(u.email).toLowerCase(), u]));
    const enriched = accounts
      .map((a) => {
        const owner =
          byId.get(a.user_id) || byEmail.get(str(a.user_email).toLowerCase());
        const openPos = positions.filter(
          (pos) => pos.account_id === a.id && pos.qty !== 0,
        );
        return {
          ...mergeAccountWithRules(a, er),
          user_name: owner?.name || "",
          user_phone: owner?.phone || "",
          open_positions_count: openPos.length,
        };
      })
      .sort(byDesc("updated_at"));
    return json({
      accounts: enriched,
      breaches: breaches.sort(byDesc("created_at")),
      events: events.sort(byDesc("created_at")),
    });
  }
  if ((p = is("GET", "/admin/funding-accounts/:id/history"))) {
    await currentAdmin();
    const acct = await db.get("trader_accounts", p.id);
    if (!acct) fail(404, "Account not found");
    const er = await getEvalRiskSettings();
    const [allVOrders, allVTrades, allVPos, allEvents, allBreaches, allTx] =
      await Promise.all([
        db.all("virtual_orders"),
        db.all("virtual_trades"),
        db.all("virtual_positions"),
        db.all("risk_events"),
        db.all("risk_breaches"),
        db.all("fund_transactions"),
      ]);
    return json({
      account: mergeAccountWithRules(acct, er),
      orders: allVOrders
        .filter((o) => o.account_id === acct.id)
        .sort(byDesc("created_at")),
      trades: allVTrades
        .filter((t) => t.account_id === acct.id)
        .sort(byDesc("created_at")),
      positions: allVPos.filter(
        (pos) => pos.account_id === acct.id && pos.qty !== 0,
      ),
      events: allEvents
        .filter((e) => e.account_id === acct.id)
        .sort(byDesc("created_at")),
      breaches: allBreaches
        .filter((b) => b.account_id === acct.id)
        .sort(byDesc("created_at")),
      transactions: allTx
        .filter((t) => t.account_id === acct.id)
        .sort(byDesc("created_at")),
    });
  }
  if (is("POST", "/admin/risk/evaluate")) {
    await currentAdmin();
    const b = await body().catch(() => ({}));
    const allAccts = await db.all("trader_accounts");
    const targetAccts = b.account_id
      ? allAccts.filter((a) => a.id === str(b.account_id))
      : allAccts;
    const res = await evaluateAccountsBatch({
      db,
      accounts: targetAccts,
      quoteMap: b.quote_overrides || undefined,
      nowIso: b.now_iso || undefined,
      settleEod: Boolean(b.settle_eod),
      origin: url.origin,
      appendEmailLog,
    });
    return json(res);
  }

  const resolveOrderProduct = async (b) => {
    const pType = str(b.product_type).trim();
    if (
      pType === PRODUCT_TYPES.INSTANT ||
      pType === PRODUCT_TYPES.ONE_STEP ||
      pType === PRODUCT_TYPES.TWO_STEP
    ) {
      const cfg = await getFundingProductsConfig();
      const sel = resolveFundingProductSelection(cfg, {
        product_type: pType,
        account_size: b.account_size,
        drawdown_mode: b.drawdown_mode,
        payout_cycle: b.payout_cycle,
        option_selling_addon: Boolean(b.option_selling_addon),
      });
      if (!sel.ok) fail(400, sel.error);
      return {
        id: sel.plan_id,
        name: sel.plan_name,
        account_size: sel.account_size,
        challenge_fee: sel.challenge_fee,
        discountable_fee:
          sel.option_selling_addon_fee != null
            ? Math.max(0, sel.challenge_fee - sel.option_selling_addon_fee)
            : sel.challenge_fee,
        coupon_eligible: sel.coupon_eligible !== false,
        product_type: sel.product_type,
        drawdown_mode: sel.drawdown_mode,
        payout_cycle: sel.payout_cycle,
        option_selling_enabled: Boolean(sel.option_selling_enabled),
        option_selling_addon_fee: num(sel.option_selling_addon_fee, 0),
        product_config_snapshot: sel.rules,
      };
    }
    let plan = await db.get("plans", str(b.plan_id));
    if (!plan) {
      const existingPlans = await db.all("plans");
      if (existingPlans.length === 0) {
        plan = DEFAULT_PLANS.find((p) => p.id === str(b.plan_id)) || null;
      }
    }
    if (!plan) fail(404, "Plan not found");
    const targetPoints = int(plan.profit_target_points, 0);
    return {
      ...plan,
      product_type: PRODUCT_TYPES.CLASSIC,
      drawdown_mode: null,
      payout_cycle: null,
      product_config_snapshot:
        targetPoints > 0 ? { profit_target_points: targetPoints } : null,
    };
  };

  if (is("POST", "/orders/upi")) {
    const b = await body();
    const cust = orderCustomer(b);
    const utr = str(b.utr).trim().toUpperCase().replace(/\s+/g, "");
    if (
      !utr ||
      utr.length < 6 ||
      utr.length > 40 ||
      !/^[A-Z0-9_-]+$/.test(utr)
    ) {
      fail(
        422,
        "Please enter a valid 6–40 character UPI UTR / reference number",
      );
    }
    const site = await db.get("settings", "site");
    const upiId = str(site?.contact?.upi_id).trim() || "indifunded@upi";
    const existingOrderId = str(b.order_id).trim();
    if (existingOrderId) {
      const existingOrder = await db.get("orders", existingOrderId);
      if (
        existingOrder &&
        existingOrder.status === "pending_payment" &&
        existingOrder.customer_email === cust.customer_email
      ) {
        const updatedOrder = {
          ...existingOrder,
          payment_method: "upi",
          upi_id: upiId || existingOrder.upi_id,
          utr,
          status: "pending_verification",
          updated_at: now(),
        };
        return json(await db.put("orders", updatedOrder));
      }
    }
    const plan = await resolveOrderProduct(b);
    const pr = await computePricing(
      plan,
      b.coupon_code,
      b.referral_code,
      cust.customer_email,
      true,
    );
    const order = {
      id: uuid(),
      plan_id: plan.id,
      plan_name: plan.name,
      plan_account_size: plan.account_size,
      product_type: plan.product_type,
      drawdown_mode: plan.drawdown_mode,
      payout_cycle: plan.payout_cycle,
      option_selling_enabled: Boolean(plan.option_selling_enabled),
      option_selling_addon_fee: num(plan.option_selling_addon_fee, 0),
      product_config_snapshot: plan.product_config_snapshot,
      amount: pr.final,
      base_amount: pr.base,
      discount_amount: pr.discount,
      coupon_code: pr.ccode,
      referral_code: pr.rcode,
      currency: "inr",
      payment_method: "upi",
      upi_id: upiId,
      utr,
      ...cust,
      status: "pending_verification",
      created_at: now(),
    };
    return json(await db.put("orders", order));
  }

  if (is("POST", "/orders/razorpay/create")) {
    const b = await body();
    const cust = orderCustomer(b);
    const [plan, site] = await Promise.all([
      resolveOrderProduct(b),
      db.get("settings", "site"),
    ]);
    const pr = await computePricing(
      plan,
      b.coupon_code,
      b.referral_code,
      cust.customer_email,
      true,
    );
    const paise = Math.round(pr.final * 100);
    if (paise < 100) fail(400, "Amount too low for online payment");
    const orderId = uuid();
    const creds = razorpayCreds();
    const razorpayConfigured = hasValidRazorpayKeys(creds);

    let qr = null;
    let razorpayQrError = "";
    if (razorpayConfigured && !isRzpQrFeatureDisabled(creds.keyId)) {
      try {
        const parsed = await withRazorpayTimeout(
          createRazorpayQr(creds, {
            orderId,
            planName: plan.name,
            productType: plan.product_type,
            customerEmail: cust.customer_email,
            amountPaise: paise,
          }),
          RZP_CALL_TIMEOUT_MS,
          "Razorpay QR creation",
        );
        if (parsed?.image_url) {
          qr = parsed;
        } else {
          razorpayQrError = "Razorpay QR API did not return a QR image URL";
          console.warn(
            "[razorpay] qrCode.create returned no image_url",
            parsed,
          );
        }
      } catch (err) {
        const rzErr = extractRazorpayError(err);
        razorpayQrError = rzErr.description || rzErr.message;
        markRzpQrFeatureDisabled(creds.keyId, razorpayQrError);
        console.warn(
          `[razorpay] qrCode.create failed (${rzErr.statusCode} ${rzErr.code}): ${rzErr.description}`,
        );
      }
    }

    if (qr?.image_url) {
      const { imageUrl, upiString } = extractRazorpayQrPayload(qr);
      const siteUpiId = str(site?.contact?.upi_id).trim() || "indifunded@upi";
      const siteBrand = str(site?.brand?.name).trim() || "IndiFunded";
      const fallbackUpiLink = `upi://pay?pa=${encodeURIComponent(siteUpiId)}&pn=${encodeURIComponent(siteBrand)}&am=${Number(pr.final).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`IndiFunded ${plan.name}`)}`;
      const resolvedUpiLink = upiString || fallbackUpiLink;
      const upiLinkIsRazorpay = Boolean(upiString);
      let qrDataUrl = "";
      if (upiString) {
        qrDataUrl = await generateFastQrDataUrl(upiString).catch(() => "");
      }
      await db.put("orders", {
        id: orderId,
        plan_id: plan.id,
        plan_name: plan.name,
        plan_account_size: plan.account_size,
        product_type: plan.product_type,
        drawdown_mode: plan.drawdown_mode,
        payout_cycle: plan.payout_cycle,
        option_selling_enabled: Boolean(plan.option_selling_enabled),
        option_selling_addon_fee: num(plan.option_selling_addon_fee, 0),
        product_config_snapshot: plan.product_config_snapshot,
        amount: pr.final,
        base_amount: pr.base,
        discount_amount: pr.discount,
        coupon_code: pr.ccode,
        referral_code: pr.rcode,
        currency: "inr",
        payment_method: "razorpay_qr",
        razorpay_qr_id: qr.id,
        razorpay_qr_image: imageUrl || qr.image_url,
        upi_link: resolvedUpiLink,
        upi_link_is_razorpay: upiLinkIsRazorpay,
        upi_id: siteUpiId,
        razorpay_payment_id: null,
        ...cust,
        status: "pending_payment",
        created_at: now(),
      });
      return json({
        order_id: orderId,
        qr_image: qr.image_url,
        qr_proxy_url: `/api/orders/razorpay/qr-image/${orderId}`,
        qr_external_url: qr.image_url,
        ...(qrDataUrl ? { qr_data_url: qrDataUrl } : {}),
        qr_id: qr.id,
        upi_id: siteUpiId,
        upi_link: resolvedUpiLink,
        upi_link_is_razorpay: upiLinkIsRazorpay,
        amount: pr.final,
        base_amount: pr.base,
        discount_amount: pr.discount,
        coupon_code: pr.ccode,
        amount_paise: paise,
        payment_mode: "razorpay_qr",
        razorpay_configured: true,
      });
    }

    // Run Razorpay Checkout order pre-creation and local UPI QR generation in parallel so fallback is instant.
    const rzpOrderPromise = razorpayConfigured
      ? withRazorpayTimeout(
          createRazorpayOrder(creds, {
            receiptId: orderId,
            amountPaise: paise,
            currency: "INR",
            notes: {
              order_id: orderId,
              plan: plan.name,
              product_type: plan.product_type,
              kind: "challenge",
              email: cust.customer_email,
            },
          }),
          RZP_CALL_TIMEOUT_MS,
          "Razorpay order creation",
        )
          .then((rzo) => rzo?.id || null)
          .catch((orderErr) => {
            const rzErr = extractRazorpayError(orderErr);
            console.warn(
              `[razorpay] orders.create fallback check failed (${rzErr.statusCode} ${rzErr.code}): ${rzErr.description}`,
            );
            return null;
          })
      : Promise.resolve(null);

    const [checkoutOrderId, { upiId, upiLink, qrImage }] = await Promise.all([
      rzpOrderPromise,
      buildUpiQrPayload({
        upiId: site?.contact?.upi_id || "indifunded@upi",
        brandName: site?.brand?.name || "IndiFunded",
        amount: pr.final,
        note: `IndiFunded ${plan.name}`,
      }),
    ]);
    await db.put("orders", {
      id: orderId,
      plan_id: plan.id,
      plan_name: plan.name,
      plan_account_size: plan.account_size,
      product_type: plan.product_type,
      drawdown_mode: plan.drawdown_mode,
      payout_cycle: plan.payout_cycle,
      product_config_snapshot: plan.product_config_snapshot,
      amount: pr.final,
      base_amount: pr.base,
      discount_amount: pr.discount,
      coupon_code: pr.ccode,
      referral_code: pr.rcode,
      currency: "inr",
      payment_method: "upi_qr",
      upi_id: upiId,
      upi_link: upiLink,
      razorpay_qr_id: null,
      razorpay_order_id: checkoutOrderId,
      razorpay_qr_image: qrImage,
      razorpay_payment_id: null,
      ...cust,
      status: "pending_payment",
      created_at: now(),
    });
    return json({
      order_id: orderId,
      qr_image: qrImage,
      qr_id: null,
      ...(checkoutOrderId
        ? {
            razorpay_order_id: checkoutOrderId,
            key_id: creds.keyId,
            customer: {
              name: cust.customer_name,
              email: cust.customer_email,
              phone: cust.customer_phone,
            },
            description: `IndiFunded ${plan.name}`,
          }
        : {}),
      upi_id: upiId,
      upi_link: upiLink,
      amount: pr.final,
      base_amount: pr.base,
      discount_amount: pr.discount,
      coupon_code: pr.ccode,
      amount_paise: paise,
      payment_mode: "upi_qr",
      razorpay_configured: razorpayConfigured,
      ...(razorpayQrError ? { razorpay_fallback_reason: razorpayQrError } : {}),
    });
  }

  if ((p = is("GET", "/orders/razorpay/qr-image/:id"))) {
    const cachedPng = rzpProxyPngCache.get(p.id);
    if (cachedPng && !process.env.VITEST) {
      return new Response(cachedPng.buffer, {
        status: 200,
        headers: {
          "content-type": cachedPng.contentType,
          "cache-control": "private, max-age=300",
        },
      });
    }
    const order = await db.get("orders", p.id);
    if (!order) fail(404, "Order not found");
    const rawImg = str(order.razorpay_qr_image).trim();
    if (rawImg.startsWith("data:image/png;base64,")) {
      const buf = Buffer.from(
        rawImg.slice("data:image/png;base64,".length),
        "base64",
      );
      if (buf.length <= 256 * 1024) {
        setBoundedMap(
          rzpProxyPngCache,
          p.id,
          { buffer: buf, contentType: "image/png" },
          24,
        );
      }
      return new Response(buf, {
        status: 200,
        headers: {
          "content-type": "image/png",
          "cache-control": "private, max-age=300",
        },
      });
    }
    if (isAllowedRazorpayImageUrl(rawImg)) {
      const fetched = await fetchRazorpayQrImageSafely(rawImg);
      if (fetched.kind === "image") {
        if (fetched.buffer.length <= 256 * 1024) {
          setBoundedMap(
            rzpProxyPngCache,
            p.id,
            { buffer: fetched.buffer, contentType: fetched.contentType },
            24,
          );
        }
        return new Response(fetched.buffer, {
          status: 200,
          headers: {
            "content-type": fetched.contentType,
            "cache-control": "private, max-age=300",
          },
        });
      }
      if (fetched.kind === "upi") {
        if (order.upi_link !== fetched.upiLink) {
          await db
            .put("orders", {
              ...order,
              upi_link: fetched.upiLink,
              upi_link_is_razorpay: true,
            })
            .catch(() => null);
        }
        const QRCode = await getQrCode();
        const png = await QRCode.toBuffer(fetched.upiLink, {
          width: QR_IMG_WIDTH,
          margin: 2,
          errorCorrectionLevel: "M",
          color: { dark: "#0b0d10", light: "#ffffff" },
        });
        setBoundedMap(
          rzpProxyPngCache,
          p.id,
          { buffer: png, contentType: "image/png" },
          24,
        );
        return new Response(png, {
          status: 200,
          headers: {
            "content-type": "image/png",
            "cache-control": "private, max-age=300",
          },
        });
      }
    }
    if (order.upi_link) {
      const QRCode = await getQrCode();
      const png = await QRCode.toBuffer(str(order.upi_link), {
        width: QR_IMG_WIDTH,
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#0b0d10", light: "#ffffff" },
      });
      setBoundedMap(
        rzpProxyPngCache,
        p.id,
        { buffer: png, contentType: "image/png" },
        24,
      );
      return new Response(png, {
        status: 200,
        headers: {
          "content-type": "image/png",
          "cache-control": "private, max-age=300",
        },
      });
    }
    const site = await db.get("settings", "site");
    const { upiLink } = await buildUpiQrPayload({
      upiId:
        str(site?.contact?.upi_id).trim() || order.upi_id || "indifunded@upi",
      brandName: site?.brand?.name || "IndiFunded",
      amount: order.amount,
      note: `IndiFunded ${order.plan_name || "Challenge"}`,
    });
    const QRCode = await getQrCode();
    const fallbackPng = await QRCode.toBuffer(upiLink, {
      width: QR_IMG_WIDTH,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0b0d10", light: "#ffffff" },
    });
    setBoundedMap(
      rzpProxyPngCache,
      p.id,
      { buffer: fallbackPng, contentType: "image/png" },
      24,
    );
    return new Response(fallbackPng, {
      status: 200,
      headers: {
        "content-type": "image/png",
        "cache-control": "private, max-age=300",
      },
    });
  }

  if ((p = is("GET", "/orders/razorpay/status/:id"))) {
    const order = await db.get("orders", p.id);
    if (!order) fail(404, "Order not found");
    if (order.status === "completed") {
      await provisionAccountForOrder(order).catch(() => null);
      return json({ status: "completed", paid: true });
    }
    const creds = razorpayCreds();
    if (!hasValidRazorpayKeys(creds))
      return json({ status: order.status, paid: false });

    let items = [];
    if (order.razorpay_qr_id) {
      const resp = await fetchRazorpayQrPayments(
        creds,
        order.razorpay_qr_id,
      ).catch(() => null);
      items = Array.isArray(resp?.items) ? resp.items : [];
    }
    if (items.length === 0 && order.razorpay_order_id) {
      const resp = await fetchRazorpayOrderPayments(
        creds,
        order.razorpay_order_id,
      ).catch(() => null);
      items = Array.isArray(resp?.items) ? resp.items : [];
    }

    const captured = items.find((x) => x.status === "captured");
    if (captured) {
      const completedOrder = {
        ...order,
        status: "completed",
        razorpay_payment_id: captured.id,
      };
      await db.put("orders", completedOrder);
      await provisionAccountForOrder(completedOrder).catch(() => null);
      if (order.razorpay_qr_id) {
        await closeRazorpayQr(creds, order.razorpay_qr_id).catch(() => null);
      }
      return json({ status: "completed", paid: true });
    }
    return json({
      status: order.status,
      paid: false,
      ...(order.upi_link
        ? {
            upi_link: order.upi_link,
            upi_link_is_razorpay: Boolean(order.upi_link_is_razorpay),
          }
        : {}),
    });
  }

  if (is("POST", "/orders/razorpay/checkout-order")) {
    const creds = requireRazorpay();
    const b = await body();
    const cust = orderCustomer(b);
    const existingOrderId = str(b.order_id).trim();
    let existingOrder = null;
    if (existingOrderId) {
      const candidate = await db.get("orders", existingOrderId);
      if (
        candidate &&
        candidate.status === "pending_payment" &&
        candidate.customer_email === cust.customer_email
      ) {
        existingOrder = candidate;
      }
    }

    const plan = existingOrder
      ? {
          id: existingOrder.plan_id,
          name: existingOrder.plan_name,
          account_size: existingOrder.plan_account_size,
          product_type: existingOrder.product_type,
          drawdown_mode: existingOrder.drawdown_mode,
          payout_cycle: existingOrder.payout_cycle,
          product_config_snapshot: existingOrder.product_config_snapshot,
        }
      : await resolveOrderProduct(b);
    const pr = existingOrder
      ? {
          final: existingOrder.amount,
          base: existingOrder.base_amount,
          discount: existingOrder.discount_amount,
          ccode: existingOrder.coupon_code,
          rcode: existingOrder.referral_code,
        }
      : await computePricing(
          plan,
          b.coupon_code,
          b.referral_code,
          cust.customer_email,
        );

    const paise = Math.round(pr.final * 100);
    if (paise < 100) fail(400, "Amount too low for online payment");
    const orderId = existingOrder ? existingOrder.id : uuid();

    if (existingOrder?.razorpay_order_id) {
      return json({
        order_id: existingOrder.id,
        razorpay_order_id: existingOrder.razorpay_order_id,
        amount: pr.final,
        amount_paise: paise,
        key_id: creds.keyId,
        customer: {
          name: cust.customer_name,
          email: cust.customer_email,
          phone: cust.customer_phone,
        },
        description: `IndiFunded ${plan.name}`,
      });
    }

    let rzo;
    try {
      rzo = await createRazorpayOrder(creds, {
        receiptId: orderId,
        amountPaise: paise,
        currency: "INR",
        notes: {
          order_id: orderId,
          plan: plan.name,
          product_type: plan.product_type,
          kind: "challenge",
          email: cust.customer_email,
        },
      });
    } catch (err) {
      const rzErr = extractRazorpayError(err);
      fail(
        rzErr.statusCode >= 400 && rzErr.statusCode < 500
          ? rzErr.statusCode
          : 502,
        `Razorpay error: ${rzErr.description}`,
      );
    }

    const orderRecord = existingOrder
      ? {
          ...existingOrder,
          payment_method: "razorpay_checkout",
          razorpay_order_id: rzo.id,
          updated_at: now(),
        }
      : {
          id: orderId,
          plan_id: plan.id,
          plan_name: plan.name,
          plan_account_size: plan.account_size,
          product_type: plan.product_type,
          drawdown_mode: plan.drawdown_mode,
          payout_cycle: plan.payout_cycle,
          option_selling_enabled: Boolean(plan.option_selling_enabled),
          option_selling_addon_fee: num(plan.option_selling_addon_fee, 0),
          product_config_snapshot: plan.product_config_snapshot,
          amount: pr.final,
          base_amount: pr.base,
          discount_amount: pr.discount,
          coupon_code: pr.ccode,
          referral_code: pr.rcode,
          currency: "inr",
          payment_method: "razorpay_checkout",
          razorpay_order_id: rzo.id,
          razorpay_payment_id: null,
          ...cust,
          status: "pending_payment",
          created_at: now(),
        };
    await db.put("orders", orderRecord);
    return json({
      order_id: orderId,
      razorpay_order_id: rzo.id,
      amount: pr.final,
      amount_paise: paise,
      key_id: creds.keyId,
      customer: {
        name: cust.customer_name,
        email: cust.customer_email,
        phone: cust.customer_phone,
      },
      description: `IndiFunded ${plan.name}`,
    });
  }

  if (is("POST", "/orders/razorpay/verify")) {
    const b = await body();
    const oid = str(b.razorpay_order_id);
    const pid = str(b.razorpay_payment_id);
    const sig = str(b.razorpay_signature);
    if (!(oid && pid && sig)) fail(400, "Missing payment fields");
    const creds = razorpayCreds();
    if (!creds.keySecret) fail(500, "Razorpay is not configured");
    if (
      !verifyRazorpayPaymentSignature({
        orderId: oid,
        paymentId: pid,
        signature: sig,
        keySecret: creds.keySecret,
      })
    )
      fail(400, "Invalid Razorpay signature");
    const order = await db.findOne(
      "orders",
      (x) => x.razorpay_order_id === oid,
    );
    if (order) {
      const completedOrder = {
        ...order,
        status: "completed",
        razorpay_payment_id: pid,
      };
      await db.put("orders", completedOrder);
      const acct = await provisionAccountForOrder(completedOrder).catch(
        () => null,
      );
      return json({
        status: "completed",
        kind: "order",
        id: order.id,
        account_id: acct?.id || null,
      });
    }
    const reg = await db.findOne(
      "league_registrations",
      (x) => x.razorpay_order_id === oid,
    );
    if (reg) {
      await db.put("league_registrations", {
        ...reg,
        status: "completed",
        razorpay_payment_id: pid,
      });
      return json({ status: "completed", kind: "league", id: reg.id });
    }
    fail(404, "Order not found");
  }

  if (is("POST", "/webhooks/razorpay")) {
    const raw = await request.text();
    const creds = razorpayCreds();
    if (!creds.webhookSecret) fail(400, "Webhook secret not configured");
    const sig = request.headers.get("x-razorpay-signature") || "";
    if (
      !verifyRazorpayWebhookSignature({
        rawBody: raw,
        signature: sig,
        webhookSecret: creds.webhookSecret,
      })
    )
      fail(400, "Invalid signature");
    let evt;
    try {
      evt = JSON.parse(raw);
    } catch {
      fail(400, "Invalid payload");
    }
    const pay = evt?.payload?.payment?.entity || {};
    const qrE = evt?.payload?.qr_code?.entity || {};
    const qrId = qrE.id || pay.qr_code_id;
    let order = null;
    if (qrId)
      order = await db.findOne("orders", (x) => x.razorpay_qr_id === qrId);
    if (!order && pay.order_id)
      order = await db.findOne(
        "orders",
        (x) => x.razorpay_order_id === pay.order_id,
      );
    if (!order && pay.notes?.order_id)
      order = await db.get("orders", str(pay.notes.order_id));
    if (order && order.status !== "completed" && pay.status === "captured") {
      const completedOrder = {
        ...order,
        status: "completed",
        razorpay_payment_id: pay.id,
      };
      await db.put("orders", completedOrder);
      await provisionAccountForOrder(completedOrder).catch(() => null);
    }
    if (!order && pay.status === "captured") {
      let reg = null;
      if (pay.order_id)
        reg = await db.findOne(
          "league_registrations",
          (x) => x.razorpay_order_id === pay.order_id,
        );
      if (!reg && pay.notes?.reg_id)
        reg = await db.get("league_registrations", str(pay.notes.reg_id));
      if (reg && reg.status !== "completed") {
        await db.put("league_registrations", {
          ...reg,
          status: "completed",
          razorpay_payment_id: pay.id,
        });
      }
    }
    return json({ status: "ok" });
  }

  if ((p = is("PATCH", "/orders/:id/status"))) {
    await currentAdmin();
    const rawStatus =
      url.searchParams.get("status") ||
      (await body().catch(() => ({})))?.status;
    const status = str(rawStatus).trim().toLowerCase();
    if (
      ![
        "pending_payment",
        "pending_verification",
        "completed",
        "rejected",
      ].includes(status)
    )
      fail(400, "Invalid status");
    const o = await db.get("orders", p.id);
    if (!o) fail(404, "Order not found");
    const ts = now();
    let updatedOrder = {
      ...o,
      status,
      updated_at: ts,
      ...(status === "completed" ? { paid_at: o.paid_at || ts } : {}),
    };
    await db.put("orders", updatedOrder);
    if (status === "completed") {
      const provisioned = await provisionAccountForOrder(updatedOrder).catch(
        () => null,
      );
      if (provisioned?.id) {
        updatedOrder = {
          ...updatedOrder,
          assigned_account_id:
            updatedOrder.assigned_account_id || provisioned.id,
          assigned_account_number: provisioned.account_number,
          assigned_account_status: provisioned.status,
        };
        await db.put("orders", updatedOrder);
      }
    }
    return json(updatedOrder);
  }
  if ((p = is("DELETE", "/orders/:id"))) {
    await currentAdmin();
    await db.del("orders", p.id);
    return json({ ok: true });
  }
  if (is("GET", "/orders")) {
    await currentAdmin();
    const [orders, allAccts] = await Promise.all([
      db.all("orders"),
      db.all("trader_accounts"),
    ]);
    const acctByOrderId = new Map();
    const acctById = new Map();
    for (const a of allAccts) {
      acctById.set(a.id, a);
      if (a.order_id && !acctByOrderId.has(a.order_id))
        acctByOrderId.set(a.order_id, a);
    }
    const enriched = orders.sort(byDesc("created_at")).map((o) => {
      const linked =
        (o.assigned_account_id && acctById.get(o.assigned_account_id)) ||
        acctByOrderId.get(o.id) ||
        null;
      return linked
        ? {
            ...o,
            assigned_account_id: o.assigned_account_id || linked.id,
            assigned_account_number:
              o.assigned_account_number || linked.account_number,
            assigned_account_status: linked.status,
            assigned_plan_name: o.assigned_plan_name || linked.plan_name,
            automation_enabled: Boolean(linked.automation_enabled ?? true),
          }
        : o;
    });
    return json(enriched);
  }
  if (is("GET", "/admin/stats")) {
    await currentAdmin();
    const safeAll = async (col) => {
      try {
        const list = await db.all(col);
        return Array.isArray(list)
          ? list.filter((item) => item && typeof item === "object")
          : [];
      } catch (err) {
        if (
          err instanceof HttpError ||
          (err &&
            (err.name === "HttpError" ||
              (typeof err.status === "number" && err.detail !== undefined)))
        ) {
          throw err;
        }
        recordApiError(err, request, `/admin/stats[${col}]`, storageMode);
        return [];
      }
    };
    const safeGetSetting = async (docId) => {
      try {
        const doc = await db.get("settings", docId);
        return doc && typeof doc === "object" ? doc : null;
      } catch (err) {
        recordApiError(
          err,
          request,
          `/admin/stats[settings:${docId}]`,
          storageMode,
        );
        return null;
      }
    };
    const [
      plans,
      blogs,
      leads,
      orders,
      payouts,
      users,
      accounts,
      certificates,
      coupons,
      tickets,
      weeklyPayouts,
      leaderboard,
      stories,
      referrals,
      siteDoc,
      fpDoc,
    ] = await Promise.all([
      ...[
        "plans",
        "blogs",
        "leads",
        "orders",
        "payout_requests",
        "users",
        "trader_accounts",
        "certificates",
        "coupons",
        "support_tickets",
        "weekly_payouts",
        "leaderboard",
        "stories",
        "referrals",
      ].map((c) => safeAll(c)),
      safeGetSetting("site"),
      safeGetSetting("funding_products"),
    ]);
    const fundingProductsCount = Array.isArray(fpDoc?.products)
      ? fpDoc.products.length
      : Array.isArray(DEFAULT_FUNDING_PRODUCTS?.products)
        ? DEFAULT_FUNDING_PRODUCTS.products.length
        : 0;
    return json({
      plans: plans.length,
      blogs: blogs.length,
      leads: leads.length,
      orders: orders.length,
      pending_orders: orders.filter(
        (o) => str(o?.status).toLowerCase() === "pending_verification",
      ).length,
      revenue: orders
        .filter((o) => str(o?.status).toLowerCase() === "completed")
        .reduce((s, o) => s + num(o?.amount), 0),
      payout_requests: payouts.length,
      pending_payouts: payouts.filter(
        (x) => str(x?.status).toLowerCase() === "pending",
      ).length,
      users: users.length,
      accounts: accounts.length,
      funded_accounts: accounts.filter(
        (a) =>
          str(a?.account_type).toLowerCase() === "funded" ||
          str(a?.status).toLowerCase() === "funded",
      ).length,
      active_accounts: accounts.filter((a) =>
        ["active", "funded"].includes(str(a?.status).toLowerCase()),
      ).length,
      certificates: certificates.length,
      coupons: coupons.length,
      active_coupons: coupons.filter((c) => couponUsable(c)).length,
      tickets: tickets.length,
      open_tickets: tickets.filter(
        (t) => !["resolved", "closed"].includes(str(t?.status).toLowerCase()),
      ).length,
      weekly_payouts: weeklyPayouts.length,
      leaderboard: leaderboard.length,
      stories: stories.length,
      referrals: referrals.length,
      funding_products: fundingProductsCount,
      site_configured: Boolean(siteDoc || DEFAULT_SETTINGS),
      storage_mode: storageMode,
      db_persistent: storageMode === "supabase" || storageMode === "postgres",
    });
  }

  if (is("GET", "/admin/diagnostics/errors")) {
    await currentAdmin();
    return json({
      storage_mode: storageMode,
      db_persistent: storageMode === "supabase" || storageMode === "postgres",
      recent_errors: Array.isArray(runtimeState.recentApiErrors)
        ? runtimeState.recentApiErrors
        : [],
    });
  }
  if (is("DELETE", "/admin/diagnostics/errors")) {
    await currentAdmin();
    runtimeState.recentApiErrors = [];
    return json({ ok: true });
  }

  if (is("GET", "/admin/google-access")) {
    await currentAdmin();
    const cfg = await getAdminGoogleAccessSettings();
    return json({
      ...cfg,
      bootstrapped_emails: [
        "growthloopp@gmail.com",
        "indifunded@gmail.com",
        "rubifunded@gmail.com",
      ],
    });
  }

  if (is("PUT", "/admin/google-access")) {
    const adm = await currentAdmin();
    const b = await body();
    const prev = await getAdminGoogleAccessSettings();
    const incomingEmails = Array.isArray(b.allowed_emails)
      ? b.allowed_emails
          .map((e) => str(e).trim().toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
          .slice(0, 50)
      : prev.allowed_emails;
    const nextCfg = {
      id: "admin_access",
      allowed_emails: [...new Set(incomingEmails)],
      allow_any_google_admin:
        b.allow_any_google_admin !== undefined
          ? Boolean(b.allow_any_google_admin)
          : prev.allow_any_google_admin,
      updated_at: now(),
      updated_by: str(adm?.email || "admin"),
    };
    await db.put("settings", nextCfg);
    clearServerDbCache("settings");
    return json({
      ...nextCfg,
      bootstrapped_emails: [
        "growthloopp@gmail.com",
        "indifunded@gmail.com",
        "rubifunded@gmail.com",
      ],
    });
  }

  if (is("POST", "/admin/google-access/authorize")) {
    const adm = await currentAdmin();
    const b = await body();
    const targetEmail = str(b.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      fail(400, "Valid Google email address is required");
    }
    const prev = await getAdminGoogleAccessSettings();
    const updatedEmails = [
      ...new Set([...prev.allowed_emails, targetEmail]),
    ].slice(0, 50);
    const nextCfg = {
      id: "admin_access",
      allowed_emails: updatedEmails,
      allow_any_google_admin: prev.allow_any_google_admin,
      updated_at: now(),
      updated_by: str(adm?.email || "admin"),
    };
    await db.put("settings", nextCfg);
    clearServerDbCache("settings");
    return json({
      ok: true,
      email: targetEmail,
      ...nextCfg,
      bootstrapped_emails: [
        "growthloopp@gmail.com",
        "indifunded@gmail.com",
        "rubifunded@gmail.com",
      ],
    });
  }

  const EXPORTABLE_COLLECTIONS = [
    "users",
    "trader_accounts",
    "orders",
    "payout_requests",
    "coupons",
    "weekly_payouts",
    "leaderboard",
    "stories",
    "leads",
    "support_tickets",
    "referrals",
    "fund_transactions",
    "virtual_orders",
    "virtual_positions",
    "virtual_trades",
    "system_meta",
    "plans",
    "blogs",
    "certificates",
    "league_registrations",
    "risk_breaches",
    "risk_events",
  ];

  if (is("GET", "/admin/security/password-status")) {
    await currentAdmin();
    const customCred = await db
      .get("local_credentials", "admin-indifunded")
      .catch(() => null);
    return json(
      {
        customPasswordSet: Boolean(customCred?.password_hash),
        updatedAt: customCred?.updated_at || null,
        adminEmail: adminEmail(),
      },
      200,
      { "cache-control": "no-store" },
    );
  }
  if (is("POST", "/admin/security/change-password")) {
    const admin = await currentAdmin();
    if (!runtimeState.adminPwChangeAttempts) {
      runtimeState.adminPwChangeAttempts = new Map();
    }
    const rateKey = `${admin.id || "admin"}:${
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
    }`;
    const windowMs = 15 * 60 * 1000;
    const nowMs = Date.now();
    const recent = (
      runtimeState.adminPwChangeAttempts.get(rateKey) || []
    ).filter((ts) => nowMs - ts < windowMs);
    if (recent.length >= 5) {
      fail(
        429,
        "Too many failed attempts. Please wait 15 minutes and try again.",
      );
    }

    const b = await body();
    const currentPassword = str(b?.current_password);
    const newPassword = str(b?.new_password);
    const confirmPassword = str(b?.confirm_password);

    if (!currentPassword || !newPassword || !confirmPassword) {
      fail(400, "All password fields are required.");
    }
    if (newPassword.length < 10) {
      fail(400, "New password must be at least 10 characters long.");
    }
    if (newPassword.length > 128) {
      fail(400, "New password must be 128 characters or fewer.");
    }
    if (newPassword !== confirmPassword) {
      fail(400, "New password and confirmation do not match.");
    }
    if (newPassword === currentPassword) {
      fail(400, "New password must be different from your current password.");
    }

    const okCurrent = await verifyAdminPasswordAsync(currentPassword);
    if (!okCurrent) {
      recent.push(nowMs);
      runtimeState.adminPwChangeAttempts.set(rateKey, recent);
      fail(401, "Current password is incorrect.");
    }

    runtimeState.adminPwChangeAttempts.delete(rateKey);
    const updatedAt = now();
    await db.put("local_credentials", {
      id: "admin-indifunded",
      password_hash: hashLocalPassword(newPassword),
      updated_at: updatedAt,
      updated_by: str(admin.email) || "admin",
    });

    const refreshedToken = signAdminToken(
      normalizeAdminEmail(admin.email || adminEmail()),
    );
    return json(
      {
        ok: true,
        customPasswordSet: true,
        updatedAt,
        token: refreshedToken,
      },
      200,
      { "cache-control": "no-store" },
    );
  }

  if (is("GET", "/admin/database/export")) {
    await currentAdmin();
    const collections = {};
    const counts = {};
    for (const col of EXPORTABLE_COLLECTIONS) {
      const docs = await db.all(col);
      collections[col] = docs;
      counts[col] = docs.length;
    }
    const siteDoc = await db.get("settings", "site");
    const fpDoc = await db.get("settings", "funding_products");
    const adminAccessDoc = await db.get("settings", "admin_access");
    const emailCfg = await db.get("settings", "email_config");
    const settingsDocs = [];
    if (siteDoc) settingsDocs.push(siteDoc);
    if (fpDoc) settingsDocs.push(fpDoc);
    if (adminAccessDoc) settingsDocs.push(adminAccessDoc);
    if (emailCfg) {
      const { smtp_password: _sp, ...safeEmailCfg } = emailCfg;
      settingsDocs.push(safeEmailCfg);
    }
    collections.settings = settingsDocs;
    counts.settings = settingsDocs.length;
    return json({
      exported_at: now(),
      collections,
      siteConfig: siteDoc || null,
      counts,
    });
  }

  if (is("POST", "/admin/database/restore")) {
    await currentAdmin();
    const b = await body();
    const incomingCols =
      b.collections &&
      typeof b.collections === "object" &&
      !Array.isArray(b.collections)
        ? b.collections
        : {};
    const allowedSet = new Set([...EXPORTABLE_COLLECTIONS, "settings"]);
    let restoredCount = 0;
    for (const [colName, docs] of Object.entries(incomingCols)) {
      if (!allowedSet.has(colName) || !Array.isArray(docs)) continue;
      for (const rawDoc of docs) {
        if (!rawDoc || typeof rawDoc !== "object" || !rawDoc.id) continue;
        if (colName === "settings") {
          const docId = str(rawDoc.id);
          if (docId === "email_config") {
            const existingEmail =
              (await db.get("settings", "email_config")) || {};
            await db.put("settings", {
              ...rawDoc,
              smtp_password: existingEmail.smtp_password || "",
            });
            restoredCount += 1;
          } else if (
            docId === "site" ||
            docId === "funding_products" ||
            docId === "admin_access"
          ) {
            const {
              email_config: _ec,
              smtp_password: _sp,
              ...safeSetting
            } = rawDoc;
            await db.put("settings", safeSetting);
            restoredCount += 1;
          }
          continue;
        }
        await db.put(colName, rawDoc);
        if (colName === "users" && rawDoc.login_password && !sb) {
          const existingCred = await db.get(
            "local_credentials",
            str(rawDoc.id),
          );
          if (!existingCred) {
            await db.put("local_credentials", {
              id: str(rawDoc.id),
              email: str(rawDoc.email).toLowerCase(),
              password_hash: hashLocalPassword(str(rawDoc.login_password)),
              created_at: rawDoc.created_at || now(),
              updated_at: now(),
            });
          }
        }
        restoredCount += 1;
      }
    }
    const incomingSite = b.siteConfig || b.site_config;
    if (
      incomingSite &&
      typeof incomingSite === "object" &&
      !Array.isArray(incomingSite)
    ) {
      const {
        email_config: _ec,
        smtp_password: _sp,
        updatedAt: _uAt,
        ...safeSite
      } = incomingSite;
      const oldSite = (await db.get("settings", "site")) || {};
      await db.put("settings", { ...oldSite, ...safeSite, id: "site" });
      restoredCount += 1;
    }
    clearServerDbCache();
    bumpSync("all");
    return json({
      ok: true,
      restored_count: restoredCount,
      restored_at: now(),
    });
  }

  // Stripe endpoints from the original are not used by the site's pages.
  if (
    is("POST", "/checkout/session") ||
    is("POST", "/webhook/stripe") ||
    (seg[0] === "checkout" && seg[1] === "status")
  ) {
    fail(410, "Card checkout is not available. Please pay via UPI.");
  }

  // ===== Weekly highest payouts =====
  if (is("GET", "/weekly-highest-payouts")) {
    const curated = (await db.all("weekly_payouts"))
      .filter((x) => x.visible)
      .sort(
        (a, b) => num(a.order) - num(b.order) || num(b.amount) - num(a.amount),
      );
    if (curated.length) {
      const seen = new Map();
      for (const r of curated)
        if (!seen.has(r.plan || "")) seen.set(r.plan || "", r);
      return publicJson(request, [...seen.values()]);
    }
    const certs = (await db.all("certificates")).filter((c) => c.visible);
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const group = (rows) => {
      const m = new Map();
      for (const c of [...rows].sort(byNum("amount", -1))) {
        if (!m.has(c.plan))
          m.set(c.plan, {
            trader_name: c.trader_name,
            amount: c.amount,
            plan: c.plan,
            account_size: c.account_size,
            payout_date: c.payout_date,
            image_url: c.image_url,
          });
      }
      return [...m.values()].sort(byNum("amount", -1));
    };
    let rows = group(certs.filter((c) => str(c.created_at) >= since));
    if (!rows.length) rows = group(certs);
    return publicJson(request, rows);
  }
  const wpFields = certFields;
  if (is("GET", "/admin/weekly-payouts")) {
    await currentAdmin();
    return json(
      (await db.all("weekly_payouts")).sort(
        (a, b) =>
          num(a.order) - num(b.order) ||
          str(b.created_at).localeCompare(str(a.created_at)),
      ),
    );
  }
  if (is("POST", "/admin/weekly-payouts")) {
    await currentAdmin();
    const doc = await db.put("weekly_payouts", {
      id: uuid(),
      ...wpFields(await body()),
      created_at: now(),
    });
    bumpSync("weekly_payouts");
    return json(doc);
  }
  if ((p = is("PUT", "/admin/weekly-payouts/:id"))) {
    await currentAdmin();
    const old = await db.get("weekly_payouts", p.id);
    if (!old) return json(null);
    const doc = await db.put("weekly_payouts", {
      ...old,
      ...wpFields(await body()),
    });
    bumpSync("weekly_payouts");
    return json(doc);
  }
  if ((p = is("DELETE", "/admin/weekly-payouts/:id"))) {
    await currentAdmin();
    await db.del("weekly_payouts", p.id);
    bumpSync("weekly_payouts");
    return json({ ok: true });
  }

  // ===== Trader League =====
  const leagueEnabled = async () =>
    !!(await db.get("system_meta", "league_enabled"))?.value;
  if (is("GET", "/league/config"))
    return publicJson(request, {
      enabled: await leagueEnabled(),
      fee_existing: LEAGUE_FEE_EXISTING,
      fee_new: LEAGUE_FEE_NEW,
    });
  if (is("PUT", "/league/config")) {
    await currentAdmin();
    const enabled = !!(await body()).enabled;
    await db.put("system_meta", {
      id: "league_enabled",
      key: "league_enabled",
      value: enabled,
      updated_at: now(),
    });
    bumpSync("league");
    return json({ enabled });
  }
  if (is("POST", "/league/register")) {
    if (!(await leagueEnabled()))
      fail(403, "Trader League registration is currently closed");
    const b = await body();
    const existing = !!b.is_existing_trader;
    if (!str(b.full_name) || !str(b.phone))
      fail(422, "Name and phone are required");
    const email = requireEmail(b.email);
    if (existing && !str(b.trader_id).trim())
      fail(400, "Trader ID is required for existing traders");
    const amount = existing ? LEAGUE_FEE_EXISTING : LEAGUE_FEE_NEW;
    const reg = {
      id: uuid(),
      full_name: str(b.full_name),
      email,
      phone: str(b.phone),
      is_existing_trader: existing,
      trader_id: str(b.trader_id),
      notes: str(b.notes),
      amount,
      status: "pending_payment",
      razorpay_qr_id: "",
      razorpay_qr_image: "",
      razorpay_order_id: "",
      razorpay_payment_id: "",
      created_at: now(),
    };
    const paise = Math.round(amount * 100);
    const creds = razorpayCreds();
    const sitePromise = db.get("settings", "site");
    if (hasValidRazorpayKeys(creds)) {
      try {
        const rzo = await withRazorpayTimeout(
          createRazorpayOrder(creds, {
            receiptId: reg.id,
            amountPaise: paise,
            currency: "INR",
            notes: { reg_id: reg.id, email, kind: "league" },
          }),
          RZP_CALL_TIMEOUT_MS,
          "Razorpay league order creation",
        );
        reg.razorpay_order_id = rzo?.id || "";
        if (reg.razorpay_order_id) {
          await db.put("league_registrations", reg);
          return json({
            registration_id: reg.id,
            razorpay_order_id: reg.razorpay_order_id,
            amount,
            amount_paise: paise,
            key_id: creds.keyId,
            customer: { name: reg.full_name, email, phone: reg.phone },
            description: "IndiFunded Trader League Registration",
            payment_mode: "razorpay_checkout",
          });
        }
      } catch (err) {
        const rzErr = extractRazorpayError(err);
        console.warn(
          `[razorpay] League orders.create failed (${rzErr.statusCode} ${rzErr.code}), falling back to UPI QR:`,
          rzErr.description,
        );
      }
    }
    const site = await sitePromise;
    const { upiId, upiLink, qrImage } = await buildUpiQrPayload({
      upiId: site?.contact?.upi_id || "indifunded@upi",
      brandName: site?.brand?.name || "IndiFunded",
      amount,
      note: "Trader League",
    });
    reg.razorpay_qr_image = qrImage;
    reg.upi_id = upiId;
    reg.upi_link = upiLink;
    await db.put("league_registrations", reg);
    return json({
      registration_id: reg.id,
      qr_image: qrImage,
      upi_id: upiId,
      upi_link: upiLink,
      amount,
      amount_paise: paise,
      customer: { name: reg.full_name, email, phone: reg.phone },
      description: "IndiFunded Trader League Registration",
      payment_mode: "upi_qr",
    });
  }
  if (is("POST", "/league/confirm-upi")) {
    const b = await body();
    const regId = str(b.registration_id).trim();
    const utr = str(b.utr).trim();
    if (!regId) fail(422, "Registration ID is required");
    if (!utr) fail(422, "UTR / Transaction Reference is required");
    const reg = await db.get("league_registrations", regId);
    if (!reg) fail(404, "Registration not found");
    const updated = {
      ...reg,
      utr,
      payment_method: "upi_qr",
      status: reg.status === "completed" ? "completed" : "pending_verification",
      updated_at: now(),
    };
    await db.put("league_registrations", updated);
    return json({ ok: true, id: updated.id, status: updated.status });
  }
  if ((p = is("GET", "/league/status/:id"))) {
    const reg = await db.get("league_registrations", p.id);
    if (!reg) fail(404, "Registration not found");
    return json({ status: reg.status, amount: reg.amount });
  }
  if (is("GET", "/league/registrations")) {
    await currentAdmin();
    return json(
      (await db.all("league_registrations")).sort(byDesc("created_at")),
    );
  }
  if ((p = is("DELETE", "/league/registrations/:id"))) {
    await currentAdmin();
    await db.del("league_registrations", p.id);
    return json({ ok: true });
  }

  // ===== Certificate AI reader =====
  if (is("POST", "/admin/certificates/analyze")) {
    await currentAdmin();
    const b = await body();
    const d = str(b.data_url);
    if (!d.startsWith("data:image/")) fail(400, "Not a valid image data URL");
    const [
      {
        readGeminiApiKey,
        callGeminiGenerateContent,
        parseImageDataUrl,
        GeminiClientError,
      },
      { readOpenAiApiKey, callOpenAiChat, OpenAiClientError },
    ] = await Promise.all([
      import("./gemini-client"),
      import("./openai-client"),
    ]);
    const geminiKey = readGeminiApiKey();
    const openAiKey = readOpenAiApiKey();
    const lovableKey = env("LOVABLE_API_KEY").trim();
    if (!geminiKey && !openAiKey && !lovableKey) {
      fail(
        503,
        "AI is not configured. Add GEMINI_API_KEY (or OPENAI_API_KEY) in Settings > Secrets.",
      );
    }
    const system =
      'You are a receipt/bank-transfer OCR assistant. You will be shown a screenshot of a UPI/bank payout receipt. Extract these fields and return ONLY valid JSON (no markdown fences, no commentary): {"name": "recipient full name", "amount": <number in INR without commas or currency symbol>, "date": "YYYY-MM-DD", "plan": "Starter | Standard | Pro (guess based on amount: <15000 Starter, 15000-30000 Standard, >30000 Pro)", "raw_text": "short summary of what the receipt shows"}. If a field is not visible, use null.';
    let rawOutputText = "";
    if (geminiKey) {
      const parsedImg = parseImageDataUrl(d);
      if (!parsedImg) fail(400, "Not a valid base64 image data URL");
      try {
        rawOutputText = await callGeminiGenerateContent({
          apiKey: geminiKey,
          systemInstruction: system,
          responseMimeType: "application/json",
          contents: {
            parts: [
              { inlineData: parsedImg },
              { text: "Extract the fields from this payout receipt." },
            ],
          },
          timeoutMs: 55000,
        });
      } catch (err) {
        if (err instanceof GeminiClientError) {
          if (
            err.status === 400 ||
            err.status === 403 ||
            (!openAiKey && !lovableKey)
          ) {
            fail(err.status, err.message);
          }
        } else if (!openAiKey && !lovableKey) {
          throw err;
        }
      }
    }
    if (!rawOutputText && openAiKey) {
      try {
        rawOutputText = await callOpenAiChat({
          apiKey: openAiKey,
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: "Extract the fields from this payout receipt.",
                },
                { type: "image_url", image_url: { url: d } },
              ],
            },
          ],
          responseFormat: { type: "json_object" },
          temperature: 0,
        });
      } catch (err) {
        if (err instanceof OpenAiClientError) {
          if (!lovableKey) fail(err.status, err.message);
        } else if (!lovableKey) {
          throw err;
        }
      }
    }
    if (!rawOutputText && lovableKey) {
      const resp = await fetch(
        "https://ai.gateway.lovable.dev/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${lovableKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: "openai/gpt-4o-mini",
            messages: [
              { role: "system", content: system },
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: "Extract the fields from this payout receipt.",
                  },
                  { type: "image_url", image_url: { url: d } },
                ],
              },
            ],
          }),
        },
      );
      if (resp.status === 429)
        fail(429, "AI rate limit reached. Please retry in a few seconds.");
      if (resp.status === 402)
        fail(402, "AI credits are used up. Add credits in workspace settings.");
      if (!resp.ok)
        fail(502, `AI analysis failed: ${(await resp.text()).slice(0, 200)}`);
      rawOutputText = str((await resp.json()).choices?.[0]?.message?.content);
    }
    const text = rawOutputText.replace(/^```(?:json)?\s*|\s*```$/gm, "").trim();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      const m = text.match(/\{[\s\S]*\}/);
      if (m)
        try {
          parsed = JSON.parse(m[0]);
        } catch {
          parsed = null;
        }
    }
    if (!parsed)
      return json({
        name: null,
        amount: null,
        date: null,
        plan: null,
        raw_text: text.slice(0, 500),
      });
    return json({
      name: parsed.name ?? null,
      amount: parsed.amount ?? null,
      date: parsed.date ?? null,
      plan: parsed.plan ?? null,
      raw_text: parsed.raw_text || "",
    });
  }

  // ===== Coupons =====
  if (is("GET", "/coupons")) {
    await currentAdmin();
    return json((await db.all("coupons")).sort(byDesc("created_at")));
  }
  if (is("POST", "/coupons")) {
    await currentAdmin();
    const f = couponFields(await body());
    if (!f.code) fail(400, "Code required");
    if (await db.findOne("coupons", (x) => x.code === f.code))
      fail(400, "Coupon code already exists");
    return json(
      await db.put("coupons", {
        ...f,
        id: uuid(),
        used_count: 0,
        created_at: now(),
      }),
    );
  }
  if ((p = is("PUT", "/coupons/:id"))) {
    await currentAdmin();
    const old = await db.get("coupons", p.id);
    if (!old) fail(404, "Coupon not found");
    return json(
      await db.put("coupons", { ...old, ...couponFields(await body()) }),
    );
  }
  if ((p = is("DELETE", "/coupons/:id"))) {
    await currentAdmin();
    await db.del("coupons", p.id);
    return json({ ok: true });
  }
  if (is("POST", "/coupons/validate")) {
    const b = await body();
    if (b.coupon_eligible === false) {
      fail(400, "Discount codes cannot be applied to the flat launch price.");
    }
    const code = str(b.code).trim().toUpperCase();
    const c = await lookupCouponDoc(code);
    if (!c || c.active === false) fail(404, "Invalid or inactive coupon");
    if (
      c.max_uses !== null &&
      c.max_uses !== undefined &&
      (c.used_count || 0) >= c.max_uses
    )
      fail(400, "Coupon usage limit reached");
    if (c.expires_at) {
      const exp = new Date(c.expires_at);
      if (!isNaN(exp.getTime()) && exp < new Date())
        fail(400, "Coupon has expired");
    }
    if (b.customer_email) {
      const onceOk = await checkCouponOncePerTrader(c, b.customer_email);
      if (!onceOk) {
        fail(400, "This coupon code can only be used once per trader.");
      }
    }
    const amount = num(b.amount);
    const discountable =
      b.discountable_amount != null
        ? Math.max(0, num(b.discountable_amount))
        : amount;
    const discount = Math.round(discountable * num(c.discount_percent)) / 100;
    return json({
      code,
      discount_percent: c.discount_percent,
      discount_amount: discount,
      final_amount: Math.max(0, Math.round(amount - discount)),
      description: c.description || "",
    });
  }

  // ===== Leaderboard =====
  if (is("GET", "/leaderboard")) {
    const limit = Math.min(int(url.searchParams.get("limit"), 20) || 20, 100);
    return publicJson(
      request,
      (await db.all("leaderboard"))
        .sort(byNum("total_payout", -1))
        .slice(0, limit),
    );
  }
  if (is("POST", "/leaderboard")) {
    await currentAdmin();
    const doc = await db.put("leaderboard", {
      ...leaderboardFields(await body()),
      id: uuid(),
      created_at: now(),
    });
    bumpSync("leaderboard");
    return json(doc);
  }
  if ((p = is("PUT", "/leaderboard/:id"))) {
    await currentAdmin();
    const old = await db.get("leaderboard", p.id);
    if (!old) fail(404, "Entry not found");
    const doc = await db.put("leaderboard", {
      ...old,
      ...leaderboardFields(await body()),
    });
    bumpSync("leaderboard");
    return json(doc);
  }
  if ((p = is("DELETE", "/leaderboard/:id"))) {
    await currentAdmin();
    await db.del("leaderboard", p.id);
    bumpSync("leaderboard");
    return json({ ok: true });
  }

  // ===== Referrals =====
  if (is("POST", "/referrals")) {
    const b = await body();
    if (!str(b.name)) fail(422, "name is required");
    const email = requireEmail(b.email);
    const existing = await db.findOne("referrals", (x) => x.email === email);
    const publicView = (r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      referrals_count: r.referrals_count || 0,
      earnings: r.earnings || 0,
      created_at: r.created_at,
    });
    if (existing) return json(publicView(existing));
    const all = await db.all("referrals");
    const base =
      str(b.name)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 6) || "TRADE";
    let code = "";
    for (let i = 0; i < 5; i++) {
      code = base + String(Math.floor(Math.random() * 10000)).padStart(4, "0");
      if (!all.some((x) => x.code === code)) break;
    }
    const doc = {
      id: uuid(),
      code,
      name: str(b.name),
      email,
      phone: str(b.phone),
      referrals_count: 0,
      earnings: 0,
      created_at: now(),
    };
    await db.put("referrals", doc);
    return json(publicView(doc));
  }
  if ((p = is("GET", "/referrals/:code"))) {
    const code = p.code.trim().toUpperCase();
    const r = await db.findOne("referrals", (x) => x.code === code);
    if (!r) fail(404, "Referral code not found");
    return json({
      code: r.code,
      name: r.name,
      referrals_count: r.referrals_count || 0,
    });
  }
  if (is("GET", "/admin/referrals")) {
    await currentAdmin();
    return json((await db.all("referrals")).sort(byDesc("created_at")));
  }
  if ((p = is("DELETE", "/admin/referrals/:id"))) {
    await currentAdmin();
    await db.del("referrals", p.id);
    return json({ ok: true });
  }

  fail(404, "Not Found");
}
