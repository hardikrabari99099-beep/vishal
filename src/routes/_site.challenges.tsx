import { createFileRoute } from "@tanstack/react-router";
import Challenges from "@/views/Challenges";
import { buildChallengesCatalogSchema, buildRouteHead } from "@/lib/seo";
import { DEFAULT_PLANS } from "@/lib/default-plans";
import { DEFAULT_FUNDING_PRODUCTS } from "@/lib/funding-products";

export const Route = createFileRoute("/_site/challenges")({
  head: () =>
    buildRouteHead({
      title: "Trading Challenges & Instant Funding India | IndiFunded",
      description:
        "Compare IndiFunded NIFTY and BANK NIFTY trading challenges (70% split), Instant Funding, and 1-Step funded accounts up to ₹10,00,000 with one-time INR fees.",
      path: "/challenges",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Trading Challenges", path: "/challenges" },
      ],
      extraSchemas: [
        buildChallengesCatalogSchema(DEFAULT_PLANS, DEFAULT_FUNDING_PRODUCTS),
      ],
    }),
  component: Challenges,
});
