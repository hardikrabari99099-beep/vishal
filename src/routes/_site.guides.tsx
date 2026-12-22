import { createFileRoute } from "@tanstack/react-router";
import { GuidesPage } from "@/views/ExtraPages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/guides")({
  head: () =>
    buildRouteHead({
      title: "Prop Trading Guides, Drawdown & Position Sizing | IndiFunded",
      description:
        "Learn how Indian prop trading works, how to pass a challenge, EOD vs intraday trailing drawdown, option charges, and exact position sizing formulas.",
      path: "/guides",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Guides", path: "/guides" },
      ],
    }),
  component: GuidesPage,
});
