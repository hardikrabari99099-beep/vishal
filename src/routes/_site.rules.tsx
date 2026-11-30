import { createFileRoute } from "@tanstack/react-router";
import { Rules } from "@/views/SimplePages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/rules")({
  head: () =>
    buildRouteHead({
      title: "Prop Trading Rules, Drawdown & Profit Split | IndiFunded",
      description:
        "Read IndiFunded trading rules for NIFTY & BANK NIFTY intraday options, 70% Classic and 80%–90% Instant/1-Step profit splits, drawdown limits, and 24h payouts.",
      path: "/rules",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Challenge Rules", path: "/rules" },
      ],
    }),
  component: Rules,
});
