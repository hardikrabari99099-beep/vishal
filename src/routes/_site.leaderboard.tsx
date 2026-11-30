import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import Leaderboard from "@/views/Leaderboard";
import { buildRouteHead, SITE_URL } from "@/lib/seo";

const fetchLeaderboard = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { handleApi } = await import("@/server/api-handler");
    const res = await handleApi(
      new Request(`${SITE_URL}/api/leaderboard?limit=30`, { method: "GET" }),
      "leaderboard",
    );
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
});

function LeaderboardRoute() {
  const { items } = Route.useLoaderData();
  return <Leaderboard initialItems={items} />;
}

export const Route = createFileRoute("/_site/leaderboard")({
  staleTime: 30_000,
  loader: async () => {
    const items = await fetchLeaderboard();
    return { items };
  },
  head: () =>
    buildRouteHead({
      title: "Top Funded Traders Leaderboard India | IndiFunded",
      description:
        "Explore top IndiFunded traders ranked by verified funded account payouts and evaluation performance across Indian stock and index markets.",
      path: "/leaderboard",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Leaderboard", path: "/leaderboard" },
      ],
    }),
  component: LeaderboardRoute,
});
