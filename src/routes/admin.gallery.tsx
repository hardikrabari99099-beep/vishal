import { createFileRoute } from "@tanstack/react-router";
import AdminGallery from "@/views/admin/AdminGallery";

export const Route = createFileRoute("/admin/gallery")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Gallery — IndiFunded Admin" },
      {
        name: "description",
        content:
          "Manage IndiFunded public gallery page visibility, photos, and status videos.",
      },
      { property: "og:title", content: "Gallery — IndiFunded Admin" },
      {
        property: "og:description",
        content:
          "Manage IndiFunded public gallery page visibility, photos, and status videos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminGallery,
});
