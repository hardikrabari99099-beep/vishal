import { createFileRoute } from "@tanstack/react-router";
import { PolicyPage } from "@/views/ExtraPages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/shipping-policy")({
  head: () =>
    buildRouteHead({
      title: "Shipping & Delivery Policy | IndiFunded",
      description:
        "IndiFunded provides 100% digital delivery of trading evaluation accounts, dashboard access, and GST tax invoices with zero physical shipping charges.",
      path: "/shipping-policy",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Shipping & Delivery Policy", path: "/shipping-policy" },
      ],
    }),
  component: () => <PolicyPage kind="shipping" />,
});
