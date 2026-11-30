import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingsProvider } from "@/context/SettingsContext";
import { DEFAULT_PLANS } from "@/lib/default-plans";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";
import { DEFAULT_FUNDING_PRODUCTS } from "@/lib/funding-products";
import {
  SITE_URL,
  buildChallengesCatalogSchema,
  buildFaqSchema,
  buildOrganizationSchema,
  buildRouteHead,
  buildWebSiteSchema,
  getCanonicalUrl,
} from "@/lib/seo";
import { Route as ChallengesRoute } from "@/routes/_site.challenges";
import { Route as FaqRoute } from "@/routes/_site.faq";
import { Route as SitemapRoute } from "@/routes/sitemap[.]xml";
import { FAQ } from "@/views/SimplePages";

describe("IndiFunded Technical SEO, AI Search & Schema Verification", () => {
  it("uses https://www.indifunded.com as the canonical SITE_URL across URL helpers", () => {
    expect(SITE_URL).toBe("https://www.indifunded.com");
    expect(getCanonicalUrl("/")).toBe("https://www.indifunded.com/");
    expect(getCanonicalUrl("/challenges/")).toBe(
      "https://www.indifunded.com/challenges",
    );
    expect(getCanonicalUrl("rules?tab=1#part-2")).toBe(
      "https://www.indifunded.com/rules",
    );
  });

  it("configures robots.txt for Google, AI Search crawlers (including OAI-SearchBot), private disallows, and www sitemap", () => {
    const robotsPath = path.resolve(process.cwd(), "public", "robots.txt");
    const robots = readFileSync(robotsPath, "utf8");

    expect(robots).toContain("User-agent: Googlebot");
    expect(robots).toContain("User-agent: Google-Extended");
    expect(robots).toContain("User-agent: OAI-SearchBot");
    expect(robots).toContain("User-agent: ChatGPT-User");
    expect(robots).toContain("User-agent: GPTBot");
    expect(robots).toContain("User-agent: PerplexityBot");
    expect(robots).toContain("User-agent: Claude-SearchBot");
    expect(robots).toContain("Disallow: /admin");
    expect(robots).toContain("Disallow: /app");
    expect(robots).toContain("Disallow: /api/");
    expect(robots).toContain("Disallow: /login");
    expect(robots).toContain("Disallow: /payout-request");
    expect(robots).toContain("Sitemap: https://www.indifunded.com/sitemap.xml");
    expect(robots).not.toMatch(/Sitemap:\s*https:\/\/indifunded\.com\//);
  });

  it("generates valid XML sitemap with www domain, public pages, and blog URLs while excluding noindex/private paths", async () => {
    const handler = SitemapRoute.options.server?.handlers?.GET as
      (() => Promise<Response>) | undefined;
    expect(handler).toBeDefined();
    const res = await handler!();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");

    const xml = await res.text();
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain("<loc>https://www.indifunded.com/</loc>");
    expect(xml).toContain("<loc>https://www.indifunded.com/challenges</loc>");
    expect(xml).toContain("<loc>https://www.indifunded.com/rules</loc>");
    expect(xml).toContain("<loc>https://www.indifunded.com/faq</loc>");
    expect(xml).toContain("<loc>https://www.indifunded.com/payouts</loc>");
    expect(xml).toContain(
      "<loc>https://www.indifunded.com/blog/rise-of-indifunded-indian-trading</loc>",
    );

    expect(xml).not.toContain("https://indifunded.com/");
    expect(xml).not.toContain("/login");
    expect(xml).not.toContain("/payout-request");
    expect(xml).not.toContain("/admin");
    expect(xml).not.toContain("/app");
  });

  it("builds complete factual Organization, WebSite, and Challenges ItemList JSON-LD without placeholder IDs", () => {
    const org = buildOrganizationSchema();
    const site = buildWebSiteSchema();
    const catalog = buildChallengesCatalogSchema(
      DEFAULT_PLANS,
      DEFAULT_FUNDING_PRODUCTS,
    );

    expect(org["@type"]).toBe("Organization");
    expect(org.url).toBe("https://www.indifunded.com/");
    expect(org.legalName).toBe("BRVS Education Pvt Ltd");
    expect(org.areaServed.name).toBe("India");
    expect(org.knowsAbout).toContain("NIFTY options trading");
    expect(JSON.stringify(org)).not.toMatch(/to be added/i);

    expect(site["@type"]).toBe("WebSite");
    expect(site.url).toBe("https://www.indifunded.com/");
    expect(site.inLanguage).toBe("en-IN");

    expect(catalog["@type"]).toBe("ItemList");
    expect(catalog.url).toBe("https://www.indifunded.com/challenges");
    expect(catalog.itemListElement.length).toBe(DEFAULT_PLANS.length + 2);
    const catalogJson = JSON.stringify(catalog);
    expect(catalogJson).toContain('"priceCurrency":"INR"');
    expect(catalogJson).toContain("Instant Funding");
    expect(catalogJson).toContain("1-Step Challenge");
  });

  it("emits canonical https://www.indifunded.com URL and SSR ItemList schema on /challenges route head", () => {
    const head = ChallengesRoute.options.head?.({} as never);
    expect(head?.links).toEqual(
      expect.arrayContaining([
        { rel: "canonical", href: "https://www.indifunded.com/challenges" },
      ]),
    );
    const scripts = head?.scripts ?? [];
    const itemListScript = scripts.find((s) =>
      String(s.children || "").includes('"@type":"ItemList"'),
    );
    expect(itemListScript).toBeDefined();
    expect(String(itemListScript?.children)).toContain("Instant Funding");
  });

  it("suppresses canonical and JSON-LD scripts when noindex is true", () => {
    const head = buildRouteHead({
      title: "Private Page",
      description: "Private page description",
      path: "/login",
      noindex: true,
    });
    expect(head.links).toEqual([]);
    expect(head.scripts).toBeUndefined();
    expect(head.meta).toEqual(
      expect.arrayContaining([
        { name: "robots", content: "noindex, nofollow" },
      ]),
    );
  });

  it("emits complete FAQPage JSON-LD in /faq head and renders all FAQ group Q&As in SSR HTML", async () => {
    const allFaqs = DEFAULT_SETTINGS.faq_groups.flatMap((g) => g.items || []);
    const schema = buildFaqSchema(allFaqs);
    expect(schema.mainEntity.length).toBe(allFaqs.length);

    const faqHead = FaqRoute.options.head?.({} as never);
    const faqScript = (faqHead?.scripts ?? []).find((s) =>
      String(s.children || "").includes('"@type":"FAQPage"'),
    );
    expect(faqScript).toBeDefined();
    expect(String(faqScript?.children)).toContain(
      "How does NIFTY and BANK NIFTY funded trading work?",
    );

    const rootRoute = createRootRoute({
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <SettingsProvider>
            <FAQ />
          </SettingsProvider>
        </QueryClientProvider>
      ),
    });
    const faqRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/faq",
      component: () => null,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([faqRoute]),
      history: createMemoryHistory({ initialEntries: ["/faq"] }),
    });
    await router.load();

    const ssrHtml = renderToString(<RouterProvider router={router} />);
    for (const item of allFaqs) {
      expect(ssrHtml).toContain(item.q);
    }
    expect(ssrHtml).toContain("BRVS Education Pvt Ltd");
    expect(ssrHtml).toContain("80% bi-weekly or 90% monthly profit split");
    expect(ssrHtml).toContain("Within 24 hours of profit verification");
  });
});
