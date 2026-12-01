import axios from "axios";

let supabaseClientPromise = null;
function getSupabaseClient() {
  if (!supabaseClientPromise) {
    supabaseClientPromise = import("@/integrations/supabase/client").then(
      (mod) => mod.supabase,
    );
  }
  return supabaseClientPromise;
}

function isVitestEnv() {
  return (
    typeof process !== "undefined" &&
    Boolean(process.env?.["VITEST"] || process.env?.["NODE_ENV"] === "test")
  );
}

// Same-origin API (implemented in src/routes/api/$.ts).
export const API = "/api";

export const api = axios.create({
  baseURL: API,
  withCredentials: false,
  timeout: 15000,
});

const ADMIN_TOKEN_KEY = "if_admin_token";
const LOCAL_SESSION_KEY = "if_local_auth_session";
let memAdminToken = "";
let memLocalSession = null;
let memSupabaseToken = "";

export function setSupabaseAccessToken(token) {
  memSupabaseToken = token ? String(token) : "";
}

export function clearSupabaseAccessToken() {
  memSupabaseToken = "";
}

export function getAdminToken() {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(ADMIN_TOKEN_KEY) || memAdminToken;
  } catch {
    return memAdminToken;
  }
}

export function setAdminToken(token) {
  memAdminToken = token || "";
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // ignore storage errors in private iframes
  }
}

export function clearAdminToken() {
  setAdminToken("");
}

export function getLocalSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        memLocalSession = parsed;
        return parsed;
      }
    }
  } catch {
    // ignore storage parse/access errors in private iframes
  }
  return memLocalSession;
}

export function setLocalSession(session) {
  memLocalSession = session || null;
  if (typeof window === "undefined") return;
  try {
    if (session) {
      window.localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(LOCAL_SESSION_KEY);
    }
  } catch {
    // ignore storage errors in private iframes
  }
}

export function clearLocalSession() {
  clearSupabaseAccessToken();
  setLocalSession(null);
}

let loggingOut = false;
export function setLoggingOut(v) {
  loggingOut = Boolean(v);
}

const PUBLIC_GET_PATH_RE =
  /^\/?(?:settings|plans|leaderboard|weekly-highest-payouts|league\/config|blogs|market|sync|stories|payouts\/verify|certificates\/verify|coupons\/validate|funding-products)(?:\/|$|\?)/i;

function hasSupabaseTokenInStorage() {
  try {
    const ls = window.localStorage;
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && /^sb-.*-auth-token/.test(k)) return true;
    }
  } catch {
    // ignore storage access errors
  }
  return false;
}

// Attach the signed-in user's session token without ever deadlocking on storage/locks.
api.interceptors.request.use(async (config) => {
  if (typeof window !== "undefined" && !loggingOut) {
    const adminToken = getAdminToken();
    if (adminToken) {
      config.headers.Authorization = `Bearer ${adminToken}`;
      return config;
    }
    const localSession = getLocalSession();
    if (localSession?.access_token) {
      config.headers.Authorization = `Bearer ${localSession.access_token}`;
      return config;
    }
    const method = String(config.method || "get").toLowerCase();
    const rawUrl = String(config.url || "");
    if (method === "get" && PUBLIC_GET_PATH_RE.test(rawUrl)) {
      return config;
    }
    if (memSupabaseToken) {
      config.headers.Authorization = `Bearer ${memSupabaseToken}`;
      return config;
    }
    const hasStoredSbToken = hasSupabaseTokenInStorage();
    if (!hasStoredSbToken && !isVitestEnv()) {
      return config;
    }
    try {
      const supabase = await getSupabaseClient();
      const sessionRes = await Promise.race([
        supabase.auth.getSession(),
        new Promise((resolve) => setTimeout(() => resolve(null), 400)),
      ]);
      const t = sessionRes?.data?.session?.access_token;
      if (t) {
        memSupabaseToken = t;
        config.headers.Authorization = `Bearer ${t}`;
      }
    } catch {
      // ignore session lookup errors
    }
  }
  return config;
});

export function formatApiError(detail, fallback = "Something went wrong.") {
  if (detail == null || detail === "") return fallback;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return (
      detail
        .map((e) =>
          e && typeof e.msg === "string" ? e.msg : JSON.stringify(e),
        )
        .join(" ") || fallback
    );
  if (detail && typeof detail.msg === "string") return detail.msg || fallback;
  return String(detail);
}

export const formatINR = (n) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
