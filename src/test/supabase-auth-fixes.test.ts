import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleApi } from "@/server/api-handler";
import { verifySupabaseUserJwt } from "@/server/supabase-server";
import { friendlyAuthError } from "@/lib/auth-messages";
import {
  api,
  clearAdminToken,
  clearLocalSession,
  clearSupabaseAccessToken,
  setSupabaseAccessToken,
} from "@/lib/api";

function b64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function createSignedEs256Jwt(
  payload: Record<string, unknown>,
  kid = "test-kid-1",
) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const pubJwk = {
    ...(publicKey.export({ format: "jwk" }) as Record<string, unknown>),
    kid,
    alg: "ES256",
    use: "sig",
  };
  const header = { alg: "ES256", typ: "JWT", kid };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = cryptoSign("sha256", Buffer.from(signingInput), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return {
    jwt: `${signingInput}.${b64url(sig)}`,
    jwks: JSON.stringify({ keys: [pubJwk] }),
  };
}

describe("Supabase Server Auth, In-Memory Token Fallback, and Error Messages", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    clearSupabaseAccessToken();
    clearLocalSession();
    clearAdminToken();
  });

  it("verifies Supabase user JWTs via @supabase/server JWKS even when SUPABASE_SECRET_KEY is absent", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { jwt, jwks } = createSignedEs256Jwt({
      sub: "sb-user-123",
      email: "sb.trader@example.in",
      role: "authenticated",
      aud: "authenticated",
      iss: "https://example.supabase.co/auth/v1",
      user_metadata: { name: "Neha Kulkarni", phone: "9876543210" },
      iat: nowSec - 10,
      exp: nowSec + 3600,
    });

    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test_key");
    vi.stubEnv("SUPABASE_JWKS", jwks);
    vi.stubEnv("SUPABASE_SECRET_KEY", "");

    const verified = await verifySupabaseUserJwt(jwt);
    expect(verified.error).toBeNull();
    expect(verified.verifiedVia).toBe("jwks");
    expect(verified.user?.id).toBe("sb-user-123");
    expect(verified.user?.email).toBe("sb.trader@example.in");

    const res = await handleApi(
      new Request("http://localhost:3000/api/auth/me", {
        method: "GET",
        headers: { authorization: `Bearer ${jwt}` },
      }),
      "auth/me",
    );
    expect(res.status).toBe(200);
    const me = await res.json();
    expect(me.id).toBe("sb-user-123");
    expect(me.email).toBe("sb.trader@example.in");
    expect(me.name).toBe("Neha Kulkarni");
  });

  it("rejects expired Supabase JWTs with 401", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { jwt, jwks } = createSignedEs256Jwt({
      sub: "sb-user-expired",
      email: "expired@example.in",
      role: "authenticated",
      iat: nowSec - 7200,
      exp: nowSec - 60,
    });

    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test_key");
    vi.stubEnv("SUPABASE_JWKS", jwks);
    vi.stubEnv("SUPABASE_SECRET_KEY", "");

    const res = await handleApi(
      new Request("http://localhost:3000/api/auth/me", {
        method: "GET",
        headers: { authorization: `Bearer ${jwt}` },
      }),
      "auth/me",
    );
    expect(res.status).toBe(401);
  });

  it("attaches in-memory Supabase bearer token in api interceptor even when localStorage throws", async () => {
    const lsSpy = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new DOMException("Storage disabled", "SecurityError");
      });

    setSupabaseAccessToken("sb.jwt.memory.token");
    const adapter = vi.fn(async (cfg) => ({
      data: { ok: true },
      status: 200,
      statusText: "OK",
      headers: {},
      config: cfg,
    }));

    await api.get("/auth/me", { adapter });
    expect(adapter).toHaveBeenCalledTimes(1);
    const sentAuth = adapter.mock.calls[0]?.[0]?.headers?.Authorization;
    expect(sentAuth).toBe("Bearer sb.jwt.memory.token");
    lsSpy.mockRestore();
  });

  it("formats Firebase and Supabase login errors cleanly", () => {
    expect(friendlyAuthError("Firebase: Error (auth/popup-blocked).")).toMatch(
      /popup was blocked/i,
    );
    expect(
      friendlyAuthError("Firebase: Error (auth/unauthorized-domain)."),
    ).toMatch(/domain is not authorized/i);
    expect(friendlyAuthError("Email not confirmed")).toMatch(
      /confirm your email/i,
    );
    expect(friendlyAuthError("Invalid login credentials")).toMatch(
      /Wrong email or password/i,
    );
  });
});
