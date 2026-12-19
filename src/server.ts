import "./lib/error-capture";

import {
  consumeLastCapturedError,
  isClientAbortError,
} from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (
    request: Request,
    env: unknown,
    ctx: unknown,
  ) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(
  response: Response,
  request: Request,
): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const captured = consumeLastCapturedError();
  if (request.signal?.aborted || isClientAbortError(captured)) {
    return new Response(null, { status: 499 });
  }

  console.error(captured ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as {
      unhandled?: unknown;
      message?: unknown;
    };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

const PUBLIC_CACHEABLE_PATHS = new Set([
  "/",
  "/challenges",
  "/rules",
  "/faq",
  "/about",
  "/payouts",
  "/verify-payout",
  "/trust",
  "/leaderboard",
  "/how-it-works",
  "/contact",
  "/blog",
  "/stories",
  "/our-traders",
  "/privacy",
  "/terms",
  "/refund-policy",
  "/risk-disclosure",
]);

type CachedPage = {
  raw: Uint8Array;
  gzip: Uint8Array | null;
  contentType: string;
  cachedAt: number;
};

const PAGE_CACHE = new Map<string, CachedPage>();
const MAX_CACHED_PAGES = 60;
const FRESH_TTL_MS = 15_000;
const STALE_TTL_MS = 300_000;
const CACHE_CONTROL_PUBLIC_HTML =
  "public, max-age=30, s-maxage=60, stale-while-revalidate=300";

function isPublicCacheableHtmlRequest(request: Request, url: URL): boolean {
  if (request.method !== "GET") return false;
  if (url.search) return false;
  const cc = request.headers.get("cache-control") ?? "";
  if (cc.includes("no-cache") || cc.includes("no-store")) return false;
  if (request.headers.get("authorization")) return false;
  const cookie = request.headers.get("cookie") ?? "";
  if (/(?:session|token|auth|sb-|ifa\.)/i.test(cookie)) return false;
  const p = url.pathname.replace(/\/+$/, "") || "/";
  return PUBLIC_CACHEABLE_PATHS.has(p) || p.startsWith("/blog/");
}

function acceptsGzip(request: Request): boolean {
  return /\bgzip\b/i.test(request.headers.get("accept-encoding") ?? "");
}

function isCompressibleType(contentType: string): boolean {
  return /^(?:text\/html|text\/plain|text\/xml|application\/json|application\/xml|image\/svg\+xml)/i.test(
    contentType,
  );
}

async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (bytes.byteLength < 1024 || typeof CompressionStream === "undefined") {
    return null;
  }
  try {
    const stream = new CompressionStream("gzip");
    const writer = stream.writable.getWriter();
    await writer.write(bytes as BufferSource);
    await writer.close();
    const compressed = await new Response(stream.readable).arrayBuffer();
    return compressed.byteLength < bytes.byteLength
      ? new Uint8Array(compressed)
      : null;
  } catch {
    return null;
  }
}

function setCachedPage(key: string, entry: CachedPage) {
  if (PAGE_CACHE.size >= MAX_CACHED_PAGES && !PAGE_CACHE.has(key)) {
    const oldest = PAGE_CACHE.keys().next().value;
    if (oldest !== undefined) PAGE_CACHE.delete(oldest);
  }
  PAGE_CACHE.set(key, entry);
}

function buildCachedResponse(entry: CachedPage, useGzip: boolean): Response {
  const sendGzip = Boolean(useGzip && entry.gzip);
  const headers = new Headers({
    "content-type": entry.contentType,
    "cache-control": CACHE_CONTROL_PUBLIC_HTML,
    vary: "Accept-Encoding",
  });
  const payload = sendGzip && entry.gzip ? entry.gzip : entry.raw;
  if (sendGzip) {
    headers.set("content-encoding", "gzip");
  }
  headers.set("content-length", String(payload.byteLength));
  return new Response(payload as BodyInit, { status: 200, headers });
}

async function maybeCompressResponse(
  response: Response,
  request: Request,
): Promise<Response> {
  if (
    response.status !== 200 ||
    response.headers.get("content-encoding") ||
    !acceptsGzip(request)
  ) {
    return response;
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (
    contentType.includes("text/event-stream") ||
    !isCompressibleType(contentType)
  ) {
    return response;
  }
  const raw = new Uint8Array(await response.arrayBuffer());
  const gzip = await gzipBytes(raw);
  const headers = new Headers(response.headers);
  headers.set("vary", "Accept-Encoding");
  if (gzip) {
    headers.set("content-encoding", "gzip");
    headers.set("content-length", String(gzip.byteLength));
    return new Response(gzip as BodyInit, { status: response.status, headers });
  }
  headers.set("content-length", String(raw.byteLength));
  return new Response(raw as BodyInit, { status: response.status, headers });
}

const inFlightRenders = new Map<string, Promise<CachedPage | null>>();

async function renderAndCachePublicPage(
  cacheKey: string,
  request: Request,
  env: unknown,
  ctx: unknown,
): Promise<CachedPage | null> {
  const existing = inFlightRenders.get(cacheKey);
  if (existing) return existing;
  const task = (async () => {
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(
        response,
        request,
      );
      const contentType = normalized.headers.get("content-type") ?? "";
      if (
        normalized.status !== 200 ||
        !contentType.includes("text/html") ||
        normalized.headers.get("content-encoding")
      ) {
        return null;
      }
      const raw = new Uint8Array(await normalized.arrayBuffer());
      if (raw.byteLength === 0 || raw.byteLength > 2_000_000) return null;
      const gzip = await gzipBytes(raw);
      const entry: CachedPage = {
        raw,
        gzip,
        contentType,
        cachedAt: Date.now(),
      };
      setCachedPage(cacheKey, entry);
      return entry;
    } catch {
      return null;
    } finally {
      inFlightRenders.delete(cacheKey);
    }
  })();
  inFlightRenders.set(cacheKey, task);
  return task;
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const url = new URL(request.url);
      if (isPublicCacheableHtmlRequest(request, url)) {
        const cacheKey = url.pathname.replace(/\/+$/, "") || "/";
        const cached = PAGE_CACHE.get(cacheKey);
        const now = Date.now();
        const useGzip = acceptsGzip(request);
        if (cached) {
          const age = now - cached.cachedAt;
          if (age < FRESH_TTL_MS) {
            return buildCachedResponse(cached, useGzip);
          }
          if (age < STALE_TTL_MS) {
            void renderAndCachePublicPage(cacheKey, request.clone(), env, ctx);
            return buildCachedResponse(cached, useGzip);
          }
        }
        const entry = await renderAndCachePublicPage(
          cacheKey,
          request,
          env,
          ctx,
        );
        if (entry) {
          return buildCachedResponse(entry, useGzip);
        }
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(
        response,
        request,
      );
      return await maybeCompressResponse(normalized, request);
    } catch (error) {
      if (request.signal?.aborted || isClientAbortError(error)) {
        return new Response(null, { status: 499 });
      }
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
