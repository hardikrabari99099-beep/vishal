import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { SITE_URL } from "../lib/seo";
import { getReviewMedia, getReviewThumbnail } from "../lib/review-media";
import { configureSupabasePublicGlobals } from "../integrations/supabase/public-config";

import appCss from "../styles.css?url";
import { Toaster } from "sonner";
import { AuthProvider } from "../context/AuthContext";
import { SettingsProvider } from "../context/SettingsContext";
import { ThemeProvider, useTheme } from "../context/ThemeContext";
import {
  PreloaderOverlay,
  MotionOrchestrator,
} from "../components/MotionSystem";
import { FirestoreErrorBoundary } from "../components/FirestoreErrorBoundary";

const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Outfit:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap";

const GTM_ID = "GTM-56SNL4F8";
const GTM_HEAD_SCRIPT = `(function(w,d,s,l,i){
  w[l]=w[l]||[];
  w.gtag=w.gtag||function(){w[l].push(arguments);};
  if(w.__ifGtmLoaded)return;
  w.__ifGtmLoaded=true;
  w.gtag('js',new Date());
  w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
  if(d.querySelector('script[src*="googletagmanager.com/gtm.js?id='+i+'"]'))return;
  var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';
  j.async=true;
  j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;
  f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');`;

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          Page not found
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back
          home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

const SSR_LOADER_TIMEOUT_MS = 2_500;

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
      timer.unref?.();
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const fetchInitialSiteSettings = createServerFn({ method: "GET" }).handler(
  async () => {
    let supabasePublic: { url: string; publishableKey: string } | null = null;
    try {
      const { getPublicSupabaseConfig } =
        await import("@/server/supabase-server");
      const pub = getPublicSupabaseConfig();
      if (pub.url && pub.publishableKey) {
        supabasePublic = { url: pub.url, publishableKey: pub.publishableKey };
      }
    } catch {
      supabasePublic = null;
    }
    try {
      const { handleApi } = await import("@/server/api-handler");
      const [settingsRes, leagueRes] = await withTimeout(
        Promise.all([
          handleApi(
            new Request(`${SITE_URL}/api/settings`, { method: "GET" }),
            "settings",
          ).catch(() => null),
          handleApi(
            new Request(`${SITE_URL}/api/league/config`, { method: "GET" }),
            "league/config",
          ).catch(() => null),
        ]),
        SSR_LOADER_TIMEOUT_MS,
        [null, null],
      );
      const data =
        settingsRes && settingsRes.ok
          ? await settingsRes.json().catch(() => null)
          : null;
      const leagueData =
        leagueRes && leagueRes.ok
          ? await leagueRes.json().catch(() => null)
          : null;
      return {
        settings:
          data && typeof data === "object" && Object.keys(data).length > 0
            ? data
            : null,
        leagueEnabled:
          leagueData && typeof leagueData === "object"
            ? Boolean(leagueData.enabled)
            : null,
        supabasePublic,
      };
    } catch {
      return { settings: null, leagueEnabled: null, supabasePublic };
    }
  },
);

function buildReviewVideoPreloadLinks(settings: unknown) {
  const links: Array<Record<string, string>> = [];
  const cfg = (
    settings as {
      video_reviews?: {
        enabled?: boolean;
        items?: Array<{ enabled?: boolean; url?: string; poster?: string }>;
      };
    } | null
  )?.video_reviews;
  if (!cfg || cfg.enabled === false || !Array.isArray(cfg.items)) return links;

  const seenOrigins = new Set<string>();
  const seenUrls = new Set<string>();
  let preloadedImages = 0;

  // Never preload full MP4 video files globally with fetchPriority="high" —
  // doing so saturates mobile connections and stalls payout photos, scripts, and fonts.
  // Keep lightweight origin preconnect + at most 1 poster image hint.
  for (const item of cfg.items) {
    if (!item || item.enabled === false) continue;
    const media = getReviewMedia(item.url || "");
    if (!media) continue;

    if (media.kind === "video" && media.url.startsWith("https://")) {
      try {
        const origin = new URL(media.url).origin;
        if (!seenOrigins.has(origin)) {
          seenOrigins.add(origin);
          links.push({
            rel: "preconnect",
            href: origin,
            crossOrigin: "anonymous",
          });
        }
      } catch {
        // ignore malformed origins
      }
    }

    const thumb = getReviewThumbnail(media, item.poster);
    if (thumb && preloadedImages < 1 && !seenUrls.has(thumb)) {
      seenUrls.add(thumb);
      preloadedImages += 1;
      links.push({
        rel: "preload",
        as: "image",
        href: thumb,
      });
    }
    if (preloadedImages >= 1) break;
  }

  return links;
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()(
  {
    shouldReload: false,
    loader: () => fetchInitialSiteSettings(),
    head: ({ loaderData }) => ({
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "theme-color", content: "#0a0c10" },
        { name: "author", content: "IndiFunded" },
        { property: "og:site_name", content: "IndiFunded" },
        { property: "og:locale", content: "en_IN" },
        { name: "twitter:site", content: "@indifunded" },
      ],
      links: [
        {
          rel: "stylesheet",
          href: appCss,
        },
        {
          rel: "icon",
          href: "/favicon.ico",
          sizes: "48x48",
        },
        {
          rel: "icon",
          href: "/favicon-48x48.png",
          type: "image/png",
          sizes: "48x48",
        },
        {
          rel: "icon",
          href: "/favicon-96x96.png",
          type: "image/png",
          sizes: "96x96",
        },
        {
          rel: "icon",
          href: "/favicon-144x144.png",
          type: "image/png",
          sizes: "144x144",
        },
        {
          rel: "icon",
          href: "/icon-192x192.png",
          type: "image/png",
          sizes: "192x192",
        },
        {
          rel: "apple-touch-icon",
          href: "/apple-touch-icon.png",
          sizes: "180x180",
        },
        { rel: "manifest", href: "/site.webmanifest" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        {
          rel: "preconnect",
          href: "https://fonts.gstatic.com",
          crossOrigin: "anonymous",
        },
        {
          rel: "stylesheet",
          href: GOOGLE_FONTS_URL,
        },
        ...buildReviewVideoPreloadLinks(loaderData?.settings),
      ],
    }),
    shellComponent: RootShell,
    component: RootComponent,
    notFoundComponent: NotFoundComponent,
    errorComponent: ErrorComponent,
  },
);

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: GTM_HEAD_SCRIPT }} />
      </head>
      <body suppressHydrationWarning>
        <noscript suppressHydrationWarning>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
            title="Google Tag Manager"
          />
        </noscript>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Toaster
      richColors
      theme={resolvedTheme === "light" ? "light" : "dark"}
      position="top-right"
    />
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const loaderData = Route.useLoaderData();
  const supabasePublic = loaderData?.supabasePublic ?? null;

  if (supabasePublic?.url && supabasePublic?.publishableKey) {
    configureSupabasePublicGlobals(supabasePublic);
  }

  useEffect(() => {
    if (supabasePublic?.url && supabasePublic?.publishableKey) {
      configureSupabasePublicGlobals(supabasePublic);
    }
  }, [supabasePublic]);

  return (
    <FirestoreErrorBoundary>
      <QueryClientProvider client={queryClient}>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <ThemeProvider>
          <SettingsProvider
            initialSettings={loaderData?.settings ?? null}
            initialLeagueEnabled={loaderData?.leagueEnabled ?? null}
          >
            <AuthProvider>
              <PreloaderOverlay />
              <MotionOrchestrator />
              <ThemedToaster />
              <Outlet />
            </AuthProvider>
          </SettingsProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </FirestoreErrorBoundary>
  );
}
