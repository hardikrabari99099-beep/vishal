import { DEFAULT_SETTINGS } from "./default-settings";

export const SITE_URL = "https://indifunded.com";
export const SITE_NAME = "IndiFunded";
export const LEGAL_NAME = "BRVS Education Pvt Ltd";
export const DEFAULT_OG_IMAGE = `${SITE_URL}/assets/aistudio/Teal_Gradient_F_Emblem_03195f4a.png`;

export const HOME_SEO_METADATA = {
  title: "Indian Prop Trading Firm | NIFTY Funding – IndiFunded",
  description:
    "Explore IndiFunded's NIFTY and BANK NIFTY trading programs, Instant Funding, 1-Step and 2-Step challenges, trading rules and INR payout terms.",
  path: "/",
};

export const HOME_SEO_FAQS: Array<{ q: string; a: string }> = [
  {
    q: "What is a prop trading firm in India?",
    a: "A prop trading firm (proprietary trading firm) allocates trading capital to skilled traders who follow defined risk rules and share a percentage of net profits. IndiFunded, operated by BRVS Education Pvt Ltd in Surat, Gujarat, offers INR-denominated evaluation challenges and instant funding programs tailored to Indian stock market traders.",
  },
  {
    q: "How does a funded trading account work in India?",
    a: "Traders select an INR account size, pay a one-time fee via UPI with no recurring monthly subscription, and trade within published profit targets and drawdown limits. Once you pass an evaluation (or start directly on Instant Funding) and complete KYC verification, you become eligible for profit-share payouts in INR.",
  },
  {
    q: "Can I trade NIFTY options through IndiFunded?",
    a: "Yes. IndiFunded Classic Challenge evaluations focus specifically on NIFTY and BANK NIFTY intraday option buying, where targets are measured in net option premium points (550 to 1,000 points depending on plan). Funded Classic accounts and Track 02 accounts support eligible NSE/BSE instruments under the published risk rules.",
  },
  {
    q: "What is Instant Funding?",
    a: "Instant Funding (Track 02 · Program A) lets traders start on a funded account from ₹50,000 to ₹10,00,000 without completing an evaluation profit target. It applies a 3% daily loss limit, a 5% trailing drawdown (Intraday or End-of-Day), a 3% permanent profit buffer, and offers an 80% bi-weekly or 90% monthly profit split.",
  },
  {
    q: "What is the difference between 1-Step and 2-Step challenges?",
    a: "A 1-Step challenge requires passing a single evaluation phase (10% profit target, 3% daily loss, 6% overall loss, 80% split), whereas a 2-Step challenge requires clearing two sequential phases (8% Phase 1, then 5% Phase 2, 5% max daily loss, 10% max drawdown, up to 90% profit split, starting at ₹999 for ₹50K launch price). IndiFunded offers 2-Step Challenges, 1-Step Challenges, Classic Challenges, and Instant Funding.",
  },
  {
    q: "What are the trading rules for IndiFunded?",
    a: "Rules vary by track and are published transparently on the Rules page before you pay. Classic Challenges trade NIFTY and BANK NIFTY intraday option buying with a 20% max drawdown once funded, Instant Funding enforces a 3% daily loss limit and 5% trailing drawdown, and 1-Step requires a 10% target with at least 3 active trading days and no maximum time limit.",
  },
  {
    q: "How do IndiFunded payouts work?",
    a: "Eligible traders submit a withdrawal request from their dashboard once profit and rule checks are met. IndiFunded targets payout processing within 24 hours of profit verification via verified Indian banking rails—UPI, IMPS, or NEFT—subject to the payout schedule of your chosen track.",
  },
  {
    q: "What are the profit-sharing terms?",
    a: "IndiFunded Classic Challenge traders keep 70% of net funded profits (30% goes to IndiFunded). On Track 02, 1-Step Funded accounts offer an 80% trader profit split, and Instant Funding offers an 80% bi-weekly or 90% monthly profit split with no hidden recurring fees.",
  },
  {
    q: "How can I verify IndiFunded payout information?",
    a: "Visitors can check published payout records in the Payout Speed Tracker on the homepage and Payouts page, or enter any Payout ID on the Verify Payout page (/verify-payout). For privacy, public payout proofs display only the last 4 characters of the bank UTR reference.",
  },
  {
    q: "Is IndiFunded a stockbroker or a simulated trading platform?",
    a: "IndiFunded is not a retail stockbroker, investment advisor, or portfolio manager. Evaluation accounts operate in a simulated trading environment inside the IndiFunded Web Terminal for skill assessment, while funded accounts are governed by profit-share agreements (and Classic rules also reference broker-supported execution on Zerodha, Angel One, Dhan, Upstox, or ATS).",
  },
];

export function normalizeSeoPath(path = "/"): string {
  const withoutQuery = String(path || "/").split("?")[0] ?? "";
  const raw = (withoutQuery.split("#")[0] ?? "").trim();
  if (!raw || raw === "/") return "/";
  const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
  return withSlash.replace(/\/+$/, "") || "/";
}

export function getCanonicalUrl(path = "/"): string {
  const clean = normalizeSeoPath(path);
  return clean === "/" ? `${SITE_URL}/` : `${SITE_URL}${clean}`;
}

export function getFullImageUrl(image?: string): string {
  if (!image) return DEFAULT_OG_IMAGE;
  if (image.startsWith("http://") || image.startsWith("https://")) return image;
  return `${SITE_URL}${image.startsWith("/") ? image : `/${image}`}`;
}

export function buildOrganizationSchema() {
  const s = DEFAULT_SETTINGS;
  const socialLinks = [
    s.social?.instagram,
    s.social?.youtube,
    s.social?.twitter,
    s.social?.facebook,
  ].filter(Boolean);

  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    alternateName: "IndiFunded India",
    legalName: s.trust?.company?.legal_name || LEGAL_NAME,
    url: `${SITE_URL}/`,
    logo: {
      "@type": "ImageObject",
      url: DEFAULT_OG_IMAGE,
      width: 1254,
      height: 1254,
    },
    description:
      "IndiFunded is an Indian proprietary trading evaluation and instant funding platform operated by BRVS Education Pvt Ltd in Surat, Gujarat, offering INR-denominated NIFTY, BANK NIFTY, and equity trading challenges, 1-Step accounts, and Instant Funding up to ₹10,00,000.",
    areaServed: {
      "@type": "Country",
      name: "India",
    },
    knowsAbout: [
      "Proprietary trading",
      "Indian stock market",
      "NIFTY options trading",
      "BANK NIFTY options trading",
      "Instant funding trading accounts",
      "Funded trading challenges",
      "NSE derivatives trading",
    ],
    email: s.contact?.email || "support@indifunded.com",
    telephone: s.contact?.phone || "+91 78019 20564",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Unique Square, Causeway, Katargam",
      addressLocality: "Surat",
      addressRegion: "Gujarat",
      addressCountry: "IN",
    },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: s.contact?.email || "support@indifunded.com",
      telephone: s.contact?.phone || "+91 78019 20564",
      url: `${SITE_URL}/contact`,
      areaServed: "IN",
      availableLanguage: ["English", "Hindi"],
    },
    sameAs: socialLinks,
  };
}

export function buildWebSiteSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: "IndiFunded India",
    url: `${SITE_URL}/`,
    description:
      "Indian proprietary trading evaluation challenges, Instant Funding, and 1-Step funded trading accounts for NIFTY, BANK NIFTY, and NSE/BSE markets.",
    inLanguage: "en-IN",
    publisher: {
      "@id": `${SITE_URL}/#organization`,
    },
  };
}

export function buildBreadcrumbSchema(
  items: Array<{ name: string; path: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: getCanonicalUrl(item.path),
    })),
  };
}

export function buildWebPageSchema({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}) {
  const url = getCanonicalUrl(path);
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: title,
    description,
    inLanguage: "en-IN",
    isPartOf: {
      "@id": `${SITE_URL}/#website`,
    },
    about: {
      "@id": `${SITE_URL}/#organization`,
    },
  };
}

export function buildFaqSchema(items: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items
      .filter((item) => item?.q && item?.a)
      .map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.a,
        },
      })),
  };
}

export function buildChallengesCatalogSchema(
  plans: Array<{
    name: string;
    account_size: number;
    challenge_fee: number;
    description?: string;
  }>,
  fundingCfg?: {
    instant_funding?: {
      enabled?: boolean;
      public_visible?: boolean;
      name?: string;
      tagline?: string;
      tiers?: Array<{
        size: number;
        intraday_price: number;
        enabled?: boolean;
        public_visible?: boolean;
      }>;
    };
    one_step?: {
      enabled?: boolean;
      public_visible?: boolean;
      name?: string;
      tagline?: string;
      tiers?: Array<{
        size: number;
        price: number;
        enabled?: boolean;
        public_visible?: boolean;
      }>;
    };
    two_step?: {
      enabled?: boolean;
      public_visible?: boolean;
      name?: string;
      tagline?: string;
      tiers?: Array<{
        size: number;
        price: number;
        enabled?: boolean;
        public_visible?: boolean;
      }>;
    };
  },
) {
  const challengesUrl = getCanonicalUrl("/challenges");
  const listItems: Array<Record<string, unknown>> = (plans || []).map(
    (p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "Product",
        name: `${p.name} Challenge — ₹${Number(p.account_size).toLocaleString("en-IN")} INR Funded Account`,
        description:
          p.description ||
          `IndiFunded ${p.name} trading evaluation challenge for Indian NIFTY and BANK NIFTY options.`,
        brand: {
          "@type": "Brand",
          name: SITE_NAME,
        },
        offers: {
          "@type": "Offer",
          url: `${challengesUrl}?program=classic`,
          price: p.challenge_fee,
          priceCurrency: "INR",
          availability: "https://schema.org/InStock",
        },
      },
    }),
  );

  const inst = fundingCfg?.instant_funding;
  if (inst?.enabled !== false && inst?.public_visible !== false) {
    const visibleTiers = (inst?.tiers || []).filter(
      (t) => t.enabled !== false && t.public_visible !== false,
    );
    if (visibleTiers.length > 0) {
      const minPrice = Math.min(...visibleTiers.map((t) => t.intraday_price));
      listItems.push({
        "@type": "ListItem",
        position: listItems.length + 1,
        item: {
          "@type": "Product",
          name: `${inst?.name || "Instant Funding"} — ₹50,000 to ₹10,00,000 Immediate Funded Account`,
          description:
            inst?.tagline ||
            "No evaluation phase. Immediate funded capital from ₹50,000 to ₹10,00,000 with 80%–90% profit split.",
          brand: {
            "@type": "Brand",
            name: SITE_NAME,
          },
          offers: {
            "@type": "Offer",
            url: `${challengesUrl}?program=instant`,
            price: minPrice,
            priceCurrency: "INR",
            availability: "https://schema.org/InStock",
          },
        },
      });
    }
  }

  const oneStep = fundingCfg?.one_step;
  if (oneStep?.enabled !== false && oneStep?.public_visible !== false) {
    const visibleTiers = (oneStep?.tiers || []).filter(
      (t) => t.enabled !== false && t.public_visible !== false,
    );
    if (visibleTiers.length > 0) {
      const minPrice = Math.min(...visibleTiers.map((t) => t.price));
      listItems.push({
        "@type": "ListItem",
        position: listItems.length + 1,
        item: {
          "@type": "Product",
          name: `${oneStep?.name || "1-Step Challenge"} — ₹1,00,000 to ₹10,00,000 Funded Account`,
          description:
            oneStep?.tagline ||
            "Single-phase 10% profit target evaluation with minimum 3 trading days, no time limit, and 80% profit split.",
          brand: {
            "@type": "Brand",
            name: SITE_NAME,
          },
          offers: {
            "@type": "Offer",
            url: `${challengesUrl}?program=one_step`,
            price: minPrice,
            priceCurrency: "INR",
            availability: "https://schema.org/InStock",
          },
        },
      });
    }
  }

  const twoStep = fundingCfg?.two_step;
  if (twoStep?.enabled !== false && twoStep?.public_visible !== false) {
    const visibleTiers = (twoStep?.tiers || []).filter(
      (t) => t.enabled !== false && t.public_visible !== false,
    );
    if (visibleTiers.length > 0) {
      const minPrice = Math.min(...visibleTiers.map((t) => t.price));
      listItems.push({
        "@type": "ListItem",
        position: listItems.length + 1,
        item: {
          "@type": "Product",
          name: `${twoStep?.name || "2-Step Challenge"} — ₹50,000 to ₹10,00,000 Funded Account`,
          description:
            twoStep?.tagline ||
            "Two-phase evaluation: 8% Phase 1, then 5% Phase 2. 5% max daily loss, 10% max drawdown, no time limit, and up to 90% profit split.",
          brand: {
            "@type": "Brand",
            name: SITE_NAME,
          },
          offers: {
            "@type": "Offer",
            url: `${challengesUrl}?program=two_step`,
            price: minPrice,
            priceCurrency: "INR",
            availability: "https://schema.org/InStock",
          },
        },
      });
    }
  }

  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "IndiFunded Trading Challenges & Instant Funding Programs",
    url: challengesUrl,
    itemListElement: listItems,
  };
}

export interface RouteHeadOptions {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  image?: string | undefined;
  noindex?: boolean;
  breadcrumbs?: Array<{ name: string; path: string }>;
  extraSchemas?: Array<Record<string, unknown>>;
}

export function buildRouteHead({
  title,
  description,
  path,
  type = "website",
  image,
  noindex = false,
  breadcrumbs,
  extraSchemas = [],
}: RouteHeadOptions) {
  const url = getCanonicalUrl(path);
  const fullImage = getFullImageUrl(image);
  const robotsContent = noindex ? "noindex, nofollow" : "index, follow";

  const meta = [
    { title },
    { name: "description", content: description },
    { name: "robots", content: robotsContent },
    { property: "og:type", content: type },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:image", content: fullImage },
    { property: "og:image:alt", content: title },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: fullImage },
    { name: "twitter:image:alt", content: title },
  ];

  const links = noindex ? [] : [{ rel: "canonical", href: url }];

  const schemas: Array<Record<string, unknown>> = noindex
    ? []
    : [
        buildWebPageSchema({ title, description, path }),
        ...(breadcrumbs && breadcrumbs.length > 0
          ? [buildBreadcrumbSchema(breadcrumbs)]
          : []),
        ...extraSchemas,
      ];

  const scripts = schemas.map((schema) => ({
    type: "application/ld+json",
    children: JSON.stringify(schema),
  }));

  return {
    meta,
    links,
    ...(scripts.length > 0 ? { scripts } : {}),
  };
}
