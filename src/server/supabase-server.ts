import fs from "node:fs";
import path from "node:path";
import {
  createAdminClient,
  createContextClient,
  resolveEnv,
  verifyCredentials,
} from "@supabase/server/core";

type SupabaseEnvOverrides = Parameters<typeof resolveEnv>[0];

export interface EnvRecord {
  [key: string]: string | undefined;
}

export interface VerifiedSupabaseUser {
  id: string;
  email: string;
  user_metadata: Record<string, unknown>;
  app_metadata: Record<string, unknown>;
  created_at?: string | undefined;
}

let cachedDotEnv: Record<string, string> | null = null;
let cachedDotEnvSig = "";

function readDotEnvFiles(): Record<string, string> {
  if (typeof process === "undefined" || process.env["VITEST"]) {
    return {};
  }

  let sig = "";
  const cwd = process.cwd();
  for (const fileName of [".env", ".env.local"]) {
    try {
      const filePath = path.resolve(cwd, fileName);
      if (fs.existsSync(filePath)) {
        sig += `${fileName}:${fs.statSync(filePath).mtimeMs};`;
      }
    } catch {
      // ignore stat errors
    }
  }

  if (cachedDotEnv && cachedDotEnvSig === sig) {
    return cachedDotEnv;
  }

  const loaded: Record<string, string> = {};
  for (const fileName of [".env", ".env.local"]) {
    try {
      const filePath = path.resolve(cwd, fileName);
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, "utf8");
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

  cachedDotEnvSig = sig;
  cachedDotEnv = loaded;
  return loaded;
}

export function getServerEnvVar(name: string, overrides?: EnvRecord): string {
  const overridden = overrides?.[name];
  if (overridden !== undefined && String(overridden).trim() !== "") {
    return String(overridden).trim();
  }
  const direct =
    typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (direct !== undefined && String(direct).trim() !== "") {
    return String(direct).trim();
  }
  const dotEnv = readDotEnvFiles();
  return dotEnv[name] ? String(dotEnv[name]).trim() : "";
}

export function getPublicSupabaseConfig(overrides?: EnvRecord): {
  url: string;
  publishableKey: string;
  jwksUrl: string;
} {
  const url = (
    getServerEnvVar("SUPABASE_URL", overrides) ||
    getServerEnvVar("VITE_SUPABASE_URL", overrides)
  ).replace(/\/+$/, "");
  const publishableKey =
    getServerEnvVar("SUPABASE_PUBLISHABLE_KEY", overrides) ||
    getServerEnvVar("VITE_SUPABASE_PUBLISHABLE_KEY", overrides);
  const jwksUrl = getServerEnvVar("SUPABASE_JWKS_URL", overrides);
  return { url, publishableKey, jwksUrl };
}

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "[::1]" ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
  );
}

function parseSafeJwksUrl(rawUrl: string): URL | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "https:") return parsed;
    if (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function parseInlineJwks(
  raw: string,
): NonNullable<SupabaseEnvOverrides>["jwks"] {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed))
      return { keys: parsed } as NonNullable<SupabaseEnvOverrides>["jwks"];
    if (
      parsed &&
      typeof parsed === "object" &&
      "keys" in parsed &&
      Array.isArray((parsed as { keys?: unknown }).keys)
    ) {
      return parsed as NonNullable<SupabaseEnvOverrides>["jwks"];
    }
    return null;
  } catch {
    return null;
  }
}

export function resolveSupabaseServerEnv(overrides?: EnvRecord) {
  const url = (
    getServerEnvVar("SUPABASE_URL", overrides) ||
    getServerEnvVar("VITE_SUPABASE_URL", overrides)
  ).replace(/\/+$/, "");
  if (!url) return null;

  const publishableKey =
    getServerEnvVar("SUPABASE_PUBLISHABLE_KEY", overrides) ||
    getServerEnvVar("VITE_SUPABASE_PUBLISHABLE_KEY", overrides);
  const secretKey =
    getServerEnvVar("SUPABASE_SECRET_KEY", overrides) ||
    getServerEnvVar("SUPABASE_SERVICE_ROLE_KEY", overrides);

  const inlineJwks = parseInlineJwks(
    getServerEnvVar("SUPABASE_JWKS", overrides),
  );
  const explicitJwksUrl = parseSafeJwksUrl(
    getServerEnvVar("SUPABASE_JWKS_URL", overrides),
  );
  const publicUrl = getServerEnvVar("SUPABASE_PUBLIC_URL", overrides);
  const derivedJwksUrl = parseSafeJwksUrl(
    `${(publicUrl || url).replace(/\/+$/, "")}/auth/v1/.well-known/jwks.json`,
  );

  const envOverrides: SupabaseEnvOverrides = {
    url,
    publishableKeys: publishableKey ? { default: publishableKey } : {},
    secretKeys: secretKey ? { default: secretKey } : {},
    jwks: inlineJwks ?? explicitJwksUrl ?? derivedJwksUrl,
  };

  const { data } = resolveEnv(envOverrides);
  return data;
}

export async function verifySupabaseUserJwt(
  token: string,
  overrides?: EnvRecord,
): Promise<{
  user: VerifiedSupabaseUser | null;
  claims: Record<string, unknown> | null;
  verifiedVia: "jwks" | "auth-api" | null;
  error: string | null;
}> {
  const cleanToken = String(token || "").trim();
  if (!cleanToken || cleanToken.startsWith("sb_")) {
    return {
      user: null,
      claims: null,
      verifiedVia: null,
      error: "Invalid token",
    };
  }

  const resolved = resolveSupabaseServerEnv(overrides);
  if (!resolved) {
    return {
      user: null,
      claims: null,
      verifiedVia: null,
      error: "Supabase is not configured",
    };
  }

  const { data, error } = await verifyCredentials(
    { token: cleanToken, apikey: null },
    { auth: "user", env: resolved },
  );

  if (!error && data?.userClaims?.id) {
    const claims = (data.jwtClaims ?? {}) as Record<string, unknown>;
    const user: VerifiedSupabaseUser = {
      id: data.userClaims.id,
      email: String(
        data.userClaims.email || claims["email"] || "",
      ).toLowerCase(),
      user_metadata:
        data.userClaims.userMetadata ||
        (claims["user_metadata"] as Record<string, unknown> | undefined) ||
        {},
      app_metadata:
        data.userClaims.appMetadata ||
        (claims["app_metadata"] as Record<string, unknown> | undefined) ||
        {},
    };
    return { user, claims, verifiedVia: "jwks", error: null };
  }

  const errMsg = error?.message || "Invalid token";
  if (/expired/i.test(errMsg)) {
    return {
      user: null,
      claims: null,
      verifiedVia: null,
      error: errMsg,
    };
  }

  // Fallback for legacy symmetric (HS256) JWTs or transient JWKS fetch failures:
  // verify directly against Supabase Auth /auth/v1/user using @supabase/server's client.
  try {
    const hasPub = Object.keys(resolved.publishableKeys || {}).length > 0;
    const hasSecret = Object.keys(resolved.secretKeys || {}).length > 0;
    if (hasPub) {
      const ctxClient = createContextClient({
        auth: { token: cleanToken },
        env: resolved,
      });
      const res = await ctxClient.auth.getUser(cleanToken);
      if (!res.error && res.data?.user?.id) {
        return {
          user: {
            id: res.data.user.id,
            email: String(res.data.user.email || "").toLowerCase(),
            user_metadata:
              (res.data.user.user_metadata as Record<string, unknown>) || {},
            app_metadata:
              (res.data.user.app_metadata as Record<string, unknown>) || {},
            created_at: res.data.user.created_at,
          },
          claims: null,
          verifiedVia: "auth-api",
          error: null,
        };
      }
    } else if (hasSecret) {
      const adminClient = createAdminClient({ env: resolved });
      const res = await adminClient.auth.getUser(cleanToken);
      if (!res.error && res.data?.user?.id) {
        return {
          user: {
            id: res.data.user.id,
            email: String(res.data.user.email || "").toLowerCase(),
            user_metadata:
              (res.data.user.user_metadata as Record<string, unknown>) || {},
            app_metadata:
              (res.data.user.app_metadata as Record<string, unknown>) || {},
            created_at: res.data.user.created_at,
          },
          claims: null,
          verifiedVia: "auth-api",
          error: null,
        };
      }
    }
  } catch {
    // ignore fallback errors and return original verification error
  }

  return {
    user: null,
    claims: null,
    verifiedVia: null,
    error: errMsg,
  };
}

export async function signInSupabasePasswordServer(
  email: string,
  password: string,
  overrides?: EnvRecord,
): Promise<{
  ok: boolean;
  access_token: string;
  refresh_token: string;
  user: VerifiedSupabaseUser | null;
  status: number;
  message: string;
}> {
  const { url, publishableKey } = getPublicSupabaseConfig(overrides);
  if (!url || !publishableKey) {
    return {
      ok: false,
      access_token: "",
      refresh_token: "",
      user: null,
      status: 503,
      message: "Supabase is not configured",
    };
  }
  try {
    const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: {
        apikey: publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(8000),
    });
    const payload = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!res.ok || typeof payload["access_token"] !== "string") {
      const msg = String(
        payload["error_description"] ||
          payload["msg"] ||
          payload["message"] ||
          "Invalid login credentials",
      );
      return {
        ok: false,
        access_token: "",
        refresh_token: "",
        user: null,
        status: res.status || 401,
        message: msg,
      };
    }
    const rawUser = (payload["user"] || {}) as Record<string, unknown>;
    const user: VerifiedSupabaseUser | null = rawUser["id"]
      ? {
          id: String(rawUser["id"]),
          email: String(rawUser["email"] || email).toLowerCase(),
          user_metadata:
            (rawUser["user_metadata"] as Record<string, unknown>) || {},
          app_metadata:
            (rawUser["app_metadata"] as Record<string, unknown>) || {},
          created_at:
            typeof rawUser["created_at"] === "string"
              ? rawUser["created_at"]
              : undefined,
        }
      : null;
    return {
      ok: true,
      access_token: String(payload["access_token"]),
      refresh_token: String(payload["refresh_token"] || ""),
      user,
      status: 200,
      message: "",
    };
  } catch (err) {
    return {
      ok: false,
      access_token: "",
      refresh_token: "",
      user: null,
      status: 502,
      message: err instanceof Error ? err.message : "Supabase request failed",
    };
  }
}

export async function recoverSupabasePasswordServer(
  email: string,
  redirectTo?: string,
  overrides?: EnvRecord,
): Promise<{ ok: boolean; status: number; message: string }> {
  const { url, publishableKey } = getPublicSupabaseConfig(overrides);
  if (!url || !publishableKey) {
    return {
      ok: false,
      status: 503,
      message: "Supabase is not configured",
    };
  }
  try {
    const endpoint = new URL(`${url}/auth/v1/recover`);
    if (redirectTo) {
      endpoint.searchParams.set("redirect_to", redirectTo);
    }
    const res = await fetch(endpoint.toString(), {
      method: "POST",
      headers: {
        apikey: publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      return {
        ok: false,
        status: res.status || 400,
        message: String(
          payload["msg"] ||
            payload["error_description"] ||
            payload["message"] ||
            "Could not send reset email",
        ),
      };
    }
    return { ok: true, status: 200, message: "" };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      message: err instanceof Error ? err.message : "Password reset failed",
    };
  }
}

export {
  createAdminClient,
  createContextClient,
  resolveEnv,
  verifyCredentials,
};
