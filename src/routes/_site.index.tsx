import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import Home from "@/views/Home";
import {
  HOME_SEO_FAQS,
  HOME_SEO_METADATA,
  SITE_URL,
  buildFaqSchema,
  buildOrganizationSchema,
  buildRouteHead,
  buildWebSiteSchema,
} from "@/lib/seo";

const HOME_SSR_TIMEOUT_MS = 2_500;

const fetchHomeInitialData = createServerFn({ method: "GET" }).handler(
  async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { handleApi } = await import("@/server/api-handler");
      const safeJson = async (url: string, endpoint: string) => {
        try {
          const res = await handleApi(
            new Request(url, { method: "GET" }),
            endpoint,
          );
          if (!res.ok) return null;
          return await res.json();
        } catch {
          return null;
        }
      };
      const [plans, leaderboard, weeklyPayouts] = await Promise.race([
        Promise.all([
          safeJson(`${SITE_URL}/api/plans`, "plans"),
          safeJson(`${SITE_URL}/api/leaderboard?limit=10`, "leaderboard"),
          safeJson(
            `${SITE_URL}/api/weekly-highest-payouts`,
            "weekly-highest-payouts",
          ),
        ]),
        new Promise<[null, null, null]>((resolve) => {
          timer = setTimeout(
            () => resolve([null, null, null]),
            HOME_SSR_TIMEOUT_MS,
          );
          timer.unref?.();
        }),
      ]);
      return {
        plans: Array.isArray(plans) && plans.length > 0 ? plans : null,
        leaderboard: Array.isArray(leaderboard) ? leaderboard : null,
        weeklyPayouts: Array.isArray(weeklyPayouts) ? weeklyPayouts : null,
      };
    } catch {
      return { plans: null, leaderboard: null, weeklyPayouts: null };
    } finally {
      if (timer) clearTimeout(timer);
    }
  },
);

function HomeRoute() {
  const data = Route.useLoaderData();
  return (
    <Home
      initialPlans={data?.plans ?? undefined}
      initialLeaderboard={data?.leaderboard ?? undefined}
      initialWeeklyPayouts={data?.weeklyPayouts ?? undefined}
    />
  );
}

export const Route = createFileRoute("/_site/")({
  staleTime: 30_000,
  loader: () => fetchHomeInitialData(),
  head: () =>
    buildRouteHead({
      title: HOME_SEO_METADATA.title,
      description: HOME_SEO_METADATA.description,
      path: HOME_SEO_METADATA.path,
      breadcrumbs: [{ name: "Home", path: "/" }],
      extraSchemas: [
        buildOrganizationSchema(),
        buildWebSiteSchema(),
        buildFaqSchema(HOME_SEO_FAQS),
      ],
    }),
  component: HomeRoute,
});
