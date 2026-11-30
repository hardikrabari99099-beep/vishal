import { createFileRoute } from "@tanstack/react-router";
import { About } from "@/views/SimplePages";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/about")({
  head: () =>
    buildRouteHead({
      title: "About IndiFunded | Indian Prop Firm by BRVS Education",
      description:
        "IndiFunded, operated by BRVS Education Pvt Ltd in Surat, India, provides structured NIFTY, BANK NIFTY, and equity funded trading accounts with transparent rules.",
      path: "/about",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "About Us", path: "/about" },
      ],
    }),
  component: About,
});
