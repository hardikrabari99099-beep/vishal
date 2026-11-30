import { createFileRoute } from "@tanstack/react-router";
import { HowItWorksPage } from "@/views/ExtraPages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/how-it-works")({
  head: () =>
    buildRouteHead({
      title: "How Funded Trading Accounts Work in India | IndiFunded",
      description:
        "See how IndiFunded works in 4 steps: purchase an INR challenge, trade NIFTY & BANK NIFTY options or Instant Funding, pass targets, and request 24h UPI payouts.",
      path: "/how-it-works",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "How It Works", path: "/how-it-works" },
      ],
    }),
  component: HowItWorksPage,
});
