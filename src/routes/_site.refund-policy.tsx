import { createFileRoute } from "@tanstack/react-router";
import { PolicyPage } from "@/views/ExtraPages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/refund-policy")({
  head: () =>
    buildRouteHead({
      title: "Refund & Cancellation Policy | IndiFunded",
      description:
        "Read IndiFunded's refund policy: full refund within 7 days if no trade is placed, duplicate payment refunds, 3rd payout fee back, and timelines.",
      path: "/refund-policy",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Refund & Cancellation Policy", path: "/refund-policy" },
      ],
    }),
  component: () => <PolicyPage kind="refund" />,
});
