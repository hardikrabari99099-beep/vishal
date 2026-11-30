import { createFileRoute } from "@tanstack/react-router";
import { TrustCenter } from "@/views/ExtraPages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/trust")({
  head: () =>
    buildRouteHead({
      title: "Trust Center & Company Verification | IndiFunded",
      description:
        "Inspect BRVS Education Pvt Ltd company details, support channels, and verifiable payout certificate records at the IndiFunded Trust & Transparency Center.",
      path: "/trust",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Trust Center", path: "/trust" },
      ],
    }),
  component: TrustCenter,
});
