import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import Home from "@/views/Home";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";
import { buildFaqSchema, buildRouteHead, SITE_URL } from "@/lib/seo";

const HOME_FAQS = (DEFAULT_SETTINGS.faq_groups || [])
  .flatMap((group) => group.items || [])
  .slice(0, 6);

const fetchHomeInitialData = createServerFn({ method: "GET" }).handler(
  async () => {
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
      const [plans, leaderboard, weeklyPayouts] = await Promise.all([
        safeJson(`${SITE_URL}/api/plans`, "plans"),
        safeJson(`${SITE_URL}/api/leaderboard?limit=10`, "leaderboard"),
        safeJson(
          `${SITE_URL}/api/weekly-highest-payouts`,
          "weekly-highest-payouts",
        ),
      ]);
      return {
        plans: Array.isArray(plans) && plans.length > 0 ? plans : null,
        leaderboard: Array.isArray(leaderboard) ? leaderboard : null,
        weeklyPayouts: Array.isArray(weeklyPayouts) ? weeklyPayouts : null,
      };
    } catch {
      return { plans: null, leaderboard: null, weeklyPayouts: null };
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
      title: "IndiFunded | Indian Trading Challenges & Funded Trader Programs",
      description:
        "Explore IndiFunded trading challenges designed for traders interested in Indian markets. Discover challenge rules, account options, trading objectives and program details.",
      path: "/",
      breadcrumbs: [{ name: "Home", path: "/" }],
      extraSchemas: HOME_FAQS.length ? [buildFaqSchema(HOME_FAQS)] : [],
    }),
  component: HomeRoute,
});
