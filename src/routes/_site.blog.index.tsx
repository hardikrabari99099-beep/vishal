import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { Blog } from "@/views/SimplePages";
import { buildRouteHead, SITE_URL } from "@/lib/seo";

const fetchPublishedBlogs = createServerFn({ method: "GET" }).handler(
  async () => {
    try {
      const { handleApi } = await import("@/server/api-handler");
      const res = await handleApi(
        new Request(`${SITE_URL}/api/blogs`, { method: "GET" }),
        "blogs",
      );
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  },
);

function BlogIndexRoute() {
  const { blogs } = Route.useLoaderData();
  return <Blog initialBlogs={blogs} />;
}

export const Route = createFileRoute("/_site/blog/")({
  loader: async () => {
    const blogs = await fetchPublishedBlogs();
    return { blogs };
  },
  head: () =>
    buildRouteHead({
      title: "Indian Prop Trading Blog & NIFTY Guides | IndiFunded",
      description:
        "Read original guides on Indian stock market prop trading, NIFTY and BANK NIFTY risk management, funded account rules, and evaluation strategies.",
      path: "/blog",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "Blog", path: "/blog" },
      ],
    }),
  component: BlogIndexRoute,
});
