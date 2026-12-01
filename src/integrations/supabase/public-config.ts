export type RuntimeSupabasePublicConfig = {
  url: string;
  publishableKey: string;
};

export function configureSupabasePublicGlobals(
  config?: { url?: string; publishableKey?: string } | null,
): RuntimeSupabasePublicConfig | null {
  const url = String(config?.url || "")
    .trim()
    .replace(/\/+$/, "");
  const publishableKey = String(config?.publishableKey || "").trim();
  if (!url || !publishableKey) return null;

  const normalized = { url, publishableKey };
  (
    globalThis as {
      __INDIFUNDED_SUPABASE_PUBLIC__?: RuntimeSupabasePublicConfig;
    }
  ).__INDIFUNDED_SUPABASE_PUBLIC__ = normalized;
  return normalized;
}
