import { createFileRoute } from "@tanstack/react-router";
import { Payouts } from "@/views/SimplePages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/payouts")({
  head: () =>
    buildRouteHead({
      title: "Funded Trader Payouts & Withdrawal Policy | IndiFunded",
      description:
        "Review IndiFunded payout terms (24-hour UPI, IMPS & NEFT processing, 70%–90% profit split, zero min/max profit limits) and submit a funded withdrawal request.",
      path: "/payouts",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Payouts", path: "/payouts" },
      ],
    }),
  component: Payouts,
});
