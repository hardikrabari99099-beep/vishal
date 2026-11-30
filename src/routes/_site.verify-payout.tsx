import { createFileRoute } from "@tanstack/react-router";
import { VerifyPayout } from "@/views/ExtraPages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/verify-payout")({
  head: () =>
    buildRouteHead({
      title: "Verify Trader Payout & QR Certificate | IndiFunded",
      description:
        "Verify any published IndiFunded payout certificate online using Payout ID, Certificate Code, or QR scan for full payout transparency.",
      path: "/verify-payout",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Verify Payout", path: "/verify-payout" },
      ],
    }),
  component: VerifyPayout,
});
