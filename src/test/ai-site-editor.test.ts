import { afterEach, describe, expect, it, vi } from "vitest";

const { generateContentSpy, googleGenAiOptions } = vi.hoisted(() => ({
  generateContentSpy: vi.fn(),
  googleGenAiOptions: [] as unknown[],
}));

vi.mock("@google/genai", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  class MockGoogleGenAI {
    models = {
      generateContent: generateContentSpy,
    };
    constructor(opts: unknown) {
      googleGenAiOptions.push(opts);
    }
  }
  return {
    ...actual,
    GoogleGenAI: MockGoogleGenAI,
  };
});

import {
  collectSettingsDiffs,
  compactSettingsForPrompt,
  deepMergeObjects,
  generateAiSiteEdit,
} from "@/server/ai-site-editor";
import { generateTradeInsights } from "@/server/insights";

describe("AI Site Editor patch utilities & multi-provider resilience", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    generateContentSpy.mockReset();
    googleGenAiOptions.length = 0;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.LOVABLE_API_KEY;
  });

  it("deep merges nested site_settings without wiping sibling keys", () => {
    const current = {
      hero: {
        chip: "Old chip",
        title_before: "Old title",
        cta_primary: "Start Challenge",
      },
      evaluation_risk: {
        profit_target_pct: 8,
        max_loss_limit: 20,
        daily_loss_limit_pct: 5,
      },
    };
    const patch = {
      hero: {
        title_before: "New title",
      },
      evaluation_risk: {
        profit_target_pct: 10,
      },
    };
    const merged = deepMergeObjects(current, patch) as typeof current;
    expect(merged.hero.title_before).toBe("New title");
    expect(merged.hero.chip).toBe("Old chip");
    expect(merged.hero.cta_primary).toBe("Start Challenge");
    expect(merged.evaluation_risk.profit_target_pct).toBe(10);
    expect(merged.evaluation_risk.max_loss_limit).toBe(20);
  });

  it("collects readable field-level diffs only for modified keys", () => {
    const before = {
      announcement: { enabled: false, text: "Welcome" },
      contact: { email: "support@indifunded.com" },
    };
    const patch = {
      announcement: { enabled: true, text: "Diwali Offer Live" },
      contact: { email: "support@indifunded.com" },
    };
    const diffs = collectSettingsDiffs(before, patch);
    expect(diffs).toEqual([
      { path: "announcement.enabled", before: "false", after: "true" },
      {
        path: "announcement.text",
        before: "Welcome",
        after: "Diwali Offer Live",
      },
    ]);
  });

  it("compacts inline base64 data URLs before building AI prompt snapshots", () => {
    const hugePng = `data:image/png;base64,${"A".repeat(4096)}`;
    const compacted = compactSettingsForPrompt({
      brand: { name: "IndiFunded", logo_url: hugePng },
      hero: { chip: "NSE/BSE" },
    }) as { brand: { name: string; logo_url: string }; hero: { chip: string } };
    expect(compacted.brand.name).toBe("IndiFunded");
    expect(compacted.hero.chip).toBe("NSE/BSE");
    expect(compacted.brand.logo_url).toMatch(/\[inline image\/png omitted/);
    expect(compacted.brand.logo_url.length).toBeLessThan(80);
  });

  it("uses @google/genai gemini-4-hydrogen first and fails over to gemini-3.1-flash-lite on 429 busy without failing", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    generateContentSpy
      .mockRejectedValueOnce(
        Object.assign(new Error("429 RESOURCE_EXHAUSTED: Model busy"), {
          status: 429,
        }),
      )
      .mockResolvedValueOnce({
        text: JSON.stringify({
          reply: "Announcement enabled and FEST25 coupon created.",
          summary_bullets: ["Enabled festive banner", "Added FEST25 coupon"],
          settings_patch_json: JSON.stringify({
            announcement: { enabled: true, text: "Festive 25% Off" },
          }),
          plan_actions: [],
          blog_actions: [],
          coupon_actions: [
            {
              action: "create",
              id: null,
              data_json: JSON.stringify({
                code: "FEST25",
                discount_percent: 25,
              }),
            },
          ],
        }),
      });

    const plan = await generateAiSiteEdit({
      prompt: "Enable festive announcement and FEST25 coupon",
      currentSettings: { announcement: { enabled: false } },
      plans: [],
      blogs: [],
      coupons: [],
    });

    expect(googleGenAiOptions[0]).toEqual({
      apiKey: "test-gemini-key",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
    expect(generateContentSpy).toHaveBeenCalledTimes(2);
    expect(generateContentSpy.mock.calls[0][0].model).toBe("gemini-4-hydrogen");
    expect(generateContentSpy.mock.calls[1][0].model).toBe(
      "gemini-3.1-flash-lite",
    );
    expect(plan.settings_patch).toEqual({
      announcement: { enabled: true, text: "Festive 25% Off" },
    });
    expect(plan.coupon_actions).toEqual([
      {
        action: "create",
        data: { code: "FEST25", discount_percent: 25 },
      },
    ]);
  });

  it("uses @google/genai for generateTradeInsights when GEMINI_API_KEY is set", async () => {
    process.env.GEMINI_API_KEY = "test-gemini-key";
    generateContentSpy.mockResolvedValueOnce({
      text: JSON.stringify({
        headline: "Consistent NIFTY Risk Control",
        summary: "Steady intraday discipline.",
        score: 88,
        metrics: [{ label: "Win Rate", value: "64%" }],
        strengths: ["Fixed stop loss"],
        weaknesses: ["Late afternoon overtrading"],
        risk_flags: [],
        next_steps: [
          {
            title: "Stop after 2 PM",
            detail: "Focus on morning momentum sessions.",
          },
        ],
      }),
    });

    const result = await generateTradeInsights({
      history: "NIFTY 24500 CE +2500\nBANKNIFTY 52000 PE -900",
      rules: { max_loss_limit: 20, trades_per_day: 3 },
    });

    expect(generateContentSpy).toHaveBeenCalledTimes(1);
    expect(generateContentSpy.mock.calls[0][0].model).toBe("gemini-4-hydrogen");
    expect(result.headline).toBe("Consistent NIFTY Risk Control");
    expect(result.score).toBe(88);
  });

  it("falls back to OpenAI Chat Completions when only OPENAI_API_KEY is set and strips protected fields", async () => {
    process.env.OPENAI_API_KEY = "sk-test-mock-openai-key";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: "Enabled festive announcement bar.",
                  summary_bullets: ["Turned on announcement banner"],
                  settings_patch_json: JSON.stringify({
                    announcement: { enabled: true, text: "Festive 25% Off" },
                    smtp_password: "should-be-stripped",
                  }),
                  plan_actions: [],
                  blog_actions: [],
                  coupon_actions: [
                    {
                      action: "create",
                      id: null,
                      data_json: JSON.stringify({
                        code: "FEST25",
                        discount_percent: 25,
                      }),
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const plan = await generateAiSiteEdit({
      prompt: "Enable festive announcement and FEST25 coupon",
      currentSettings: { announcement: { enabled: false } },
      plans: [],
      blogs: [],
      coupons: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer sk-test-mock-openai-key",
    );
    expect(plan.settings_patch).toEqual({
      announcement: { enabled: true, text: "Festive 25% Off" },
    });
    expect(plan.coupon_actions).toEqual([
      {
        action: "create",
        data: { code: "FEST25", discount_percent: 25 },
      },
    ]);
  });

  it("calls OpenAI Chat Completions for generateTradeInsights when only OPENAI_API_KEY is set", async () => {
    process.env.OPENAI_API_KEY = "sk-test-mock-openai-key";
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  headline: "Disciplined Nifty Scalping",
                  summary: "Good risk discipline overall.",
                  score: 104,
                  metrics: [{ label: "Win Rate", value: "62%" }],
                  strengths: ["Consistent stop loss"],
                  weaknesses: ["Slightly early exits"],
                  risk_flags: [],
                  next_steps: [
                    {
                      title: "Hold winners longer",
                      detail: "Trail stops to 1:2 RR.",
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await generateTradeInsights({
      history: "NIFTY 24500 CE +2500\nBANKNIFTY 52000 PE -900",
      rules: { max_loss_limit: 20, trades_per_day: 3 },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.headline).toBe("Disciplined Nifty Scalping");
    expect(result.score).toBe(100);
  });
});
