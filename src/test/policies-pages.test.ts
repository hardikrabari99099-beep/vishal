import { describe, expect, it } from "vitest";
import { getPolicyDocument, TRADING_GUIDES } from "@/lib/policies-data";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";

describe("IndiFunded policy pages, guides, and 28 FAQs", () => {
  const contact = {
    brandName: "IndiFunded",
    companyName: "BRVS Education Pvt Ltd",
    email: "support@indifunded.com",
    phone: "+91 78019 20564",
    address: "Unique Square, Causeway, Katargam, Surat, Gujarat, India",
  };

  it("generates complete Terms (17), Privacy (11), Refund (9), Shipping (5), and Risk docs without third-party branding", () => {
    const terms = getPolicyDocument("terms", contact);
    const privacy = getPolicyDocument("privacy", contact);
    const refund = getPolicyDocument("refund", contact);
    const shipping = getPolicyDocument("shipping", contact);
    const risk = getPolicyDocument("risk", contact);

    expect(terms.sections).toHaveLength(17);
    expect(privacy.sections).toHaveLength(11);
    expect(refund.sections).toHaveLength(9);
    expect(shipping.sections).toHaveLength(5);
    expect(risk.sections.length).toBeGreaterThanOrEqual(4);

    const combined = JSON.stringify([
      terms,
      privacy,
      refund,
      shipping,
      risk,
      TRADING_GUIDES,
      DEFAULT_SETTINGS.faq_groups,
    ]);
    expect(combined).toContain("IndiFunded");
    expect(combined).not.toMatch(/indiefunded/i);
    expect(combined).not.toContain("INDIE10");
    expect(combined).not.toContain("U85499RJ2026PTC117436");
    expect(combined).not.toContain("08AAJCI0982R1ZR");
    expect(combined).not.toContain("Garvit Karagwal");
    expect(combined).not.toContain("Pilani");
    expect(combined).not.toContain("7627 029 791");
    expect(combined).not.toContain("hardikrabari99099@gmail.com");
  });

  it("includes all 28 FAQs across faq_groups and all 4 trading guides", () => {
    const allFaqs = (DEFAULT_SETTINGS.faq_groups || []).flatMap(
      (g) => g.items || [],
    );
    expect(allFaqs.length).toBeGreaterThanOrEqual(28);
    expect(TRADING_GUIDES).toHaveLength(4);
  });
});
