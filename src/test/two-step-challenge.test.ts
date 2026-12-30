import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_FUNDING_PRODUCTS,
  OPTION_SELLING_ADDON_PRICES,
  PRODUCT_TYPES,
  computeAccountRiskSnapshot,
  normalizeFundingProductsConfig,
  resolveFundingProductSelection,
} from "@/lib/funding-products";
import { triggerChallengePass } from "@/server/risk-engine";
import { handleApi } from "@/server/api-handler";

type MemDoc = { id: string; [key: string]: unknown };

function makeMemDb() {
  const cols = new Map<string, Map<string, MemDoc>>();
  const ensure = (col: string) => {
    if (!cols.has(col)) cols.set(col, new Map());
    return cols.get(col)!;
  };
  return {
    get: async (col: string, id: string) => ensure(col).get(id) ?? null,
    put: async (col: string, doc: MemDoc) => {
      ensure(col).set(doc.id, structuredClone(doc));
      return structuredClone(doc);
    },
    del: async (col: string, id: string) => {
      ensure(col).delete(id);
    },
    all: async (col: string) =>
      [...ensure(col).values()].map((d) => structuredClone(d)),
    findOne: async (col: string, pred: (d: MemDoc) => boolean) => {
      for (const d of ensure(col).values()) {
        if (pred(d)) return structuredClone(d);
      }
      return null;
    },
  };
}

describe("2-Step Challenge plans, Option Selling add-on & branding", () => {
  it("defines the exact 6 2-Step tiers, prices, discounted prices, and Option Selling add-on fees", () => {
    const cfg = normalizeFundingProductsConfig(DEFAULT_FUNDING_PRODUCTS);
    expect(cfg.two_step.phase1_profit_target_pct).toBe(8);
    expect(cfg.two_step.phase2_profit_target_pct).toBe(5);
    expect(cfg.two_step.daily_loss_limit_pct).toBe(5);
    expect(cfg.two_step.overall_loss_limit_pct).toBe(10);
    expect(cfg.two_step.coupon_code).toBe("INDI10");

    expect(
      cfg.two_step.tiers.map((t) => ({
        size: t.size,
        price: t.price,
        discounted: t.discounted_price,
        eligible: t.coupon_eligible,
        addon: t.option_selling_price,
      })),
    ).toEqual([
      { size: 50000, price: 999, discounted: 999, eligible: false, addon: 599 },
      {
        size: 100000,
        price: 2499,
        discounted: 2249,
        eligible: true,
        addon: 1099,
      },
      {
        size: 200000,
        price: 3699,
        discounted: 3329,
        eligible: true,
        addon: 1699,
      },
      {
        size: 300000,
        price: 4999,
        discounted: 4499,
        eligible: true,
        addon: 2099,
      },
      {
        size: 500000,
        price: 6999,
        discounted: 6299,
        eligible: true,
        addon: 2999,
      },
      {
        size: 1000000,
        price: 11999,
        discounted: 10799,
        eligible: true,
        addon: 4699,
      },
    ]);
    expect(OPTION_SELLING_ADDON_PRICES[50000]).toBe(599);
    expect(OPTION_SELLING_ADDON_PRICES[1000000]).toBe(4699);
  });

  it("resolves 2-Step selection with optional Option Selling add-on server-authoritatively", () => {
    const sel = resolveFundingProductSelection(DEFAULT_FUNDING_PRODUCTS, {
      product_type: PRODUCT_TYPES.TWO_STEP,
      account_size: 200000,
      option_selling_addon: true,
    });
    expect(sel.ok).toBe(true);
    if (sel.ok) {
      expect(sel.challenge_fee).toBe(3699 + 1699);
      expect(sel.option_selling_enabled).toBe(true);
      expect(sel.option_selling_addon_fee).toBe(1699);
      expect(sel.rules.phase1_profit_target_pct).toBe(8);
      expect(sel.rules.phase2_profit_target_pct).toBe(5);
      expect(sel.rules.daily_loss_limit_pct).toBe(5);
      expect(sel.rules.overall_loss_limit_pct).toBe(10);
    }

    const launch = resolveFundingProductSelection(DEFAULT_FUNDING_PRODUCTS, {
      product_type: PRODUCT_TYPES.TWO_STEP,
      account_size: 50000,
      option_selling_addon: false,
    });
    expect(launch.ok).toBe(true);
    if (launch.ok) {
      expect(launch.challenge_fee).toBe(999);
      expect(launch.coupon_eligible).toBe(false);
    }
  });

  it("auto-advances 2-Step Phase 1 -> Phase 2 -> Funded preserving Option Selling add-on", async () => {
    const db = makeMemDb();
    const p1 = {
      id: "acct-ts-1",
      account_number: "IF-2P1-000001",
      user_id: "u1",
      user_email: "trader@example.com",
      plan_id: "two-step-100000-os",
      plan_name: "2-Step Challenge ₹1,00,000 + Option Selling",
      account_type: "Challenge",
      product_type: PRODUCT_TYPES.TWO_STEP,
      starting_capital: 100000,
      balance: 108500,
      profit_target_pct: 8,
      phase1_profit_target_pct: 8,
      phase2_profit_target_pct: 5,
      daily_loss_limit_pct: 5,
      overall_loss_limit_pct: 10,
      max_loss_limit: 10,
      min_trading_days: 3,
      profit_split: 90,
      option_selling_enabled: true,
      auto_activate_funded: true,
      status: "Active",
    };
    await db.put("trader_accounts", p1);

    const snap1 = computeAccountRiskSnapshot({ account: p1 });
    expect(snap1.profit_target_pct).toBe(8);
    const res1 = await triggerChallengePass({
      db,
      account: p1,
      snapshot: snap1,
    });
    expect(res1.fundedAccount?.product_type).toBe(
      PRODUCT_TYPES.TWO_STEP_PHASE2,
    );
    expect(res1.fundedAccount?.profit_target_pct).toBe(5);
    expect(res1.fundedAccount?.option_selling_enabled).toBe(true);
    expect(res1.fundedAccount?.status).toBe("Active");

    const p2 = { ...res1.fundedAccount, balance: 105500 };
    const snap2 = computeAccountRiskSnapshot({ account: p2 });
    expect(snap2.profit_target_pct).toBe(5);
    const res2 = await triggerChallengePass({
      db,
      account: p2,
      snapshot: snap2,
    });
    expect(res2.fundedAccount?.product_type).toBe(
      PRODUCT_TYPES.TWO_STEP_FUNDED,
    );
    expect(res2.fundedAccount?.profit_target_pct).toBe(0);
    expect(res2.fundedAccount?.profit_split).toBe(90);
    expect(res2.fundedAccount?.option_selling_enabled).toBe(true);
    expect(res2.fundedAccount?.status).toBe("Funded");
  });

  it("validates INDI10 for eligible 2-Step tiers and rejects flat launch price", async () => {
    const reqOk = new Request("http://localhost:3000/api/coupons/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: "INDI10",
        amount: 2499,
        discountable_amount: 2499,
        coupon_eligible: true,
      }),
    });
    const resOk = await handleApi(reqOk, "coupons/validate");
    expect(resOk.status).toBe(200);
    const okData = await resOk.json();
    expect(okData.discount_percent).toBe(10);
    expect(okData.final_amount).toBe(2249);

    const reqFlat = new Request("http://localhost:3000/api/coupons/validate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        code: "INDI10",
        amount: 999,
        coupon_eligible: false,
      }),
    });
    const resFlat = await handleApi(reqFlat, "coupons/validate");
    expect(resFlat.status).toBe(400);
  });

  it("contains zero IndieFunded or INDIE10 branding in updated source files", () => {
    const files = [
      "src/lib/funding-products.js",
      "src/views/Challenges.jsx",
      "src/lib/seo.ts",
      "src/components/DrawdownSimulator.jsx",
      "src/views/admin/AdminFundingProducts.jsx",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
      expect(content).not.toMatch(/indiefunded/i);
      expect(content).not.toMatch(/indie10/i);
    }
  });
});
