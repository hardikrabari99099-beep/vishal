import { createFileRoute } from "@tanstack/react-router";
import { FAQ } from "@/views/SimplePages";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";
import { buildFaqSchema, buildRouteHead } from "@/lib/seo";

const ALL_FAQS = (DEFAULT_SETTINGS.faq_groups || []).flatMap(
  (group) => group.items || [],
);

export const Route = createFileRoute("/_site/faq")({
  head: () =>
    buildRouteHead({
      title: "Prop Trading FAQs, SEBI & Payout Rules India | IndiFunded",
      description:
        "Answers on IndiFunded prop trading in India, SEBI model, NIFTY & BANK NIFTY option rules, Instant Funding, broker connections, account scaling, and UPI payouts.",
      path: "/faq",
      breadcrumbs: [
        { name: "Home", path: "/" },
        { name: "FAQs", path: "/faq" },
      ],
      extraSchemas: ALL_FAQS.length ? [buildFaqSchema(ALL_FAQS)] : [],
    }),
  component: FAQ,
});
