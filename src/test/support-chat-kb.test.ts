import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSupportKnowledgeBase } from "@/server/support-chat-kb";
import { buildSupportSystemInstruction } from "@/server/support-chat";

describe("Support Chat knowledge base & IndiFunded branding", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("replaces all IndieFunded references with IndiFunded and excludes third-party legal IDs", () => {
    const kb = buildSupportKnowledgeBase({
      brandName: "IndiFunded",
      companyName: "BRVS Education Pvt Ltd",
      contactEmail: "support@indifunded.com",
      contactPhone: "+91 78019 20564",
      officeAddress: "Unique Square, Causeway, Katargam, Surat, Gujarat, India",
      website: "indifunded.com",
    });

    expect(kb).toContain("IndiFunded");
    expect(kb).toContain("BRVS Education Pvt Ltd");
    expect(kb).toContain("support@indifunded.com");
    expect(kb).toContain("+91 78019 20564");

    // Must never contain third-party brand or entity details
    expect(kb).not.toMatch(/indiefunded/i);
    expect(kb).not.toContain("INDIE10");
    expect(kb).not.toContain("U85499RJ2026PTC117436");
    expect(kb).not.toContain("08AAJCI0982R1ZR");
    expect(kb).not.toContain("Garvit Karagwal");
    expect(kb).not.toContain("Pilani");
    expect(kb).not.toContain("7627 029 791");
    expect(kb).not.toContain("hardikrabari99099@gmail.com");
  });

  it("includes Terms, Privacy, Refund, Shipping, 28 FAQs, and Guides facts in system instruction", () => {
    const instruction = buildSupportSystemInstruction({
      brandName: "IndiFunded",
      tagline: "India's 1st prop trading firm.",
      contactEmail: "support@indifunded.com",
      contactPhone: "+91 78019 20564",
      companyName: "BRVS Education Pvt Ltd",
      officeAddress: "Surat, Gujarat, India",
      website: "indifunded.com",
      plansSummary:
        "- Starter (classic): Account ₹1,00,000, One-time Fee ₹4,999",
      rulesSummary: "- No Hidden Rules & 70/30 Profit Split",
      faqSummary: "Q: Is IndiFunded SEBI registered?\nA: No.",
    });

    expect(instruction).toContain("Terms & Conditions");
    expect(instruction).toContain("Privacy Policy");
    expect(instruction).toContain("DPDP Act, 2023");
    expect(instruction).toContain("Refund & Cancellation Policy");
    expect(instruction).toContain("Shipping & Delivery Policy");
    expect(instruction).toContain("7 days of purchase");
    expect(instruction).toContain("3rd Performance reward");
    expect(instruction).toContain("14 Sep 2026");
    expect(instruction).toContain("30-calendar-day inactivity");
    expect(instruction).toContain("₹999 Starter");
    expect(instruction).toContain("25% off retry code");
    expect(instruction).toContain("14-day ₹1,00,000 1-Step free trial");
    expect(instruction).toContain("₹40L");
    expect(instruction).toContain("Option Selling add-on");
    expect(instruction).toContain("Basket orders");
    expect(instruction).toContain("Lightning mode");
    expect(instruction).toContain("SAC 999294");
    expect(instruction).toContain("Consumer Protection Act, 2019");
    expect(instruction).toContain("SAME language");
    expect(instruction).toContain("One-time Fee ₹4,999");
    expect(instruction).toContain("No Hidden Rules & 70/30 Profit Split");
    expect(instruction).toContain("Is IndiFunded SEBI registered?");
  });

  it("handles /api/support-chat/message gracefully when GEMINI_API_KEY is unset without faking AI output", async () => {
    const origKey = process.env["GEMINI_API_KEY"];
    delete process.env["GEMINI_API_KEY"];
    try {
      const { handleApi } = await import("@/server/api-handler");
      const req = new Request(
        "http://localhost:3000/api/support-chat/message",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: "trader@example.com",
            name: "Trader",
            message: "Refund policy kya hai?",
            mode: "ai",
            history: [],
          }),
        },
      );
      const res = await handleApi(req, "support-chat/message");
      expect(res.status).toBe(503);
      const data = await res.json();
      expect(String(data.detail || "")).toContain("Talk to a person");
    } finally {
      if (origKey !== undefined) process.env["GEMINI_API_KEY"] = origKey;
    }
  });
});
