import "./lib/error-capture";

import { promisify } from "node:util";
import { gzip as gzipCallback } from "node:zlib";
import {
  consumeLastCapturedError,
  isClientAbortError,
} from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

const gzipAsync = promisify(gzipCallback);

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

const TRACKING_PARAM_RE = /^(?:utm_[a-z_]+|gclid|fbclid|srsltid|msclkid)$/i;

type CachedPage = {
  raw: Uint8Array;
  gzip: Uint8Array | null;
  byteSize: number;
  contentType: string;
  cachedAt: number;
};

const PAGE_CACHE = new Map<string, CachedPage>();
let pageCacheTotalBytes = 0;
const MAX_CACHED_PAGES = 20;
const MAX_SINGLE_PAGE_BYTES = 512_000;
const MAX_CACHE_BYTES = 6 * 1024 * 1024;
const MAX_COMPRESS_RESPONSE_BYTES = 2 * 1024 * 1024;
const FRESH_TTL_MS = 15_000;
const STALE_TTL_MS = 300_000;
const SSR_RENDER_TIMEOUT_MS = 8_000;
const CACHE_CONTROL_PUBLIC_HTML =
  "public, max-age=30, s-maxage=60, stale-while-revalidate=300";

function hasOnlyTrackingParams(url: URL): boolean {
  if (!url.search) return true;
  for (const key of url.searchParams.keys()) {
    if (!TRACKING_PARAM_RE.test(key)) return false;
  }
  return true;
}

function isPublicCacheableHtmlRequest(request: Request, url: URL): boolean {
  if (request.method !== "GET") return false;
  if (!hasOnlyTrackingParams(url)) return false;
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
  if (bytes.byteLength < 1024) {
    return null;
  }
  try {
    const compressed = await gzipAsync(bytes, { level: 6 });
    return compressed.byteLength < bytes.byteLength
      ? new Uint8Array(
          compressed.buffer,
          compressed.byteOffset,
          compressed.byteLength,
        )
      : null;
  } catch {
    return null;
  }
}

function setCachedPage(key: string, entry: CachedPage) {
  const existing = PAGE_CACHE.get(key);
  if (existing) {
    pageCacheTotalBytes -= existing.byteSize;
    PAGE_CACHE.delete(key);
  }
  while (
    PAGE_CACHE.size > 0 &&
    (PAGE_CACHE.size >= MAX_CACHED_PAGES ||
      pageCacheTotalBytes + entry.byteSize > MAX_CACHE_BYTES)
  ) {
    const oldestKey = PAGE_CACHE.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = PAGE_CACHE.get(oldestKey);
    if (oldest) pageCacheTotalBytes -= oldest.byteSize;
    PAGE_CACHE.delete(oldestKey);
  }
  if (entry.byteSize <= MAX_CACHE_BYTES) {
    PAGE_CACHE.set(key, entry);
    pageCacheTotalBytes += entry.byteSize;
  }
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
  const declaredLen = Number(response.headers.get("content-length") || "0");
  if (declaredLen > MAX_COMPRESS_RESPONSE_BYTES) {
    return response;
  }
  const raw = new Uint8Array(await response.arrayBuffer());
  if (raw.byteLength > MAX_COMPRESS_RESPONSE_BYTES) {
    return new Response(raw as BodyInit, {
      status: response.status,
      headers: response.headers,
    });
  }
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

function buildCleanBackgroundRequest(request: Request, url: URL): Request {
  const cleanUrl = `${url.origin}${url.pathname}`;
  const headers = new Headers();
  const accept = request.headers.get("accept");
  if (accept) headers.set("accept", accept);
  const ua = request.headers.get("user-agent");
  if (ua) headers.set("user-agent", ua);
  return new Request(cleanUrl, { method: "GET", headers });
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const renderTask = (async () => {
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
        if (raw.byteLength === 0 || raw.byteLength > MAX_SINGLE_PAGE_BYTES)
          return null;
        const gzip = await gzipBytes(raw);
        const entry: CachedPage = {
          raw,
          gzip,
          byteSize: raw.byteLength + (gzip ? gzip.byteLength : 0),
          contentType,
          cachedAt: Date.now(),
        };
        setCachedPage(cacheKey, entry);
        return entry;
      })();

      const timeoutTask = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), SSR_RENDER_TIMEOUT_MS);
        timer.unref?.();
      });

      return await Promise.race([renderTask, timeoutTask]);
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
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
            void renderAndCachePublicPage(
              cacheKey,
              buildCleanBackgroundRequest(request, url),
              env,
              ctx,
            );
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
