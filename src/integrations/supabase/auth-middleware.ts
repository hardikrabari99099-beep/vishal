import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { Database } from "./types";
import {
  createContextClient,
  getPublicSupabaseConfig,
  resolveSupabaseServerEnv,
  verifySupabaseUserJwt,
} from "@/server/supabase-server";

export const requireSupabaseAuth = createMiddleware({
  type: "function",
}).server(async ({ next }) => {
  const { url: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY } =
    getPublicSupabaseConfig();

  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    const missing = [
      ...(!SUPABASE_URL ? ["SUPABASE_URL"] : []),
      ...(!SUPABASE_PUBLISHABLE_KEY ? ["SUPABASE_PUBLISHABLE_KEY"] : []),
    ];
    const message = `Missing Supabase environment variable(s): ${missing.join(", ")}. Set them in your server environment (Render dashboard or local .env).`;
    console.error(`[Supabase] ${message}`);
    throw new Error(message);
  }

  const request = getRequest();

  if (!request?.headers) {
    throw new Error("Unauthorized: No request headers available");
  }

  const authHeader = request.headers.get("authorization");

  if (!authHeader) {
    throw new Error("Unauthorized: No authorization header provided");
  }

  if (!authHeader.startsWith("Bearer ")) {
    throw new Error("Unauthorized: Only Bearer tokens are supported");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new Error("Unauthorized: No token provided");
  }

  if (token.split(".").length !== 3) {
    throw new Error("Unauthorized: Invalid token");
  }

  const verified = await verifySupabaseUserJwt(token);
  const resolved = resolveSupabaseServerEnv();
  if (!resolved) {
    throw new Error("Supabase configuration is incomplete");
  }

  const supabase = createContextClient<Database>({
    auth: { token },
    env: resolved,
  });

  if (verified.user?.id) {
    const claims = verified.claims ?? {
      sub: verified.user.id,
      email: verified.user.email,
      user_metadata: verified.user.user_metadata,
      app_metadata: verified.user.app_metadata,
    };
    return next({
      context: {
        supabase,
        userId: verified.user.id,
        claims,
      },
    });
  }

  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims) {
    throw new Error("Unauthorized: Invalid token");
  }

  if (!data.claims.sub) {
    throw new Error("Unauthorized: No user ID found in token");
  }

  return next({
    context: {
      supabase,
      userId: data.claims.sub,
      claims: data.claims as Record<string, unknown>,
    },
  });
});
