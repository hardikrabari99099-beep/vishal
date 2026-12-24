import { createFileRoute } from "@tanstack/react-router";
import Gallery from "@/views/Gallery";
import { buildRouteHead } from "@/lib/seo";

export const Route = createFileRoute("/_site/gallery")({
  head: () =>
    buildRouteHead({
      title: "Gallery — Awards, Videos & Moments | IndiFunded",
      description:
        "Browse IndiFunded's photo and video gallery featuring awards, platform walkthroughs, trader summits, and milestone certificates.",
      path: "/gallery",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Gallery", path: "/gallery" },
      ],
    }),
  component: Gallery,
});
