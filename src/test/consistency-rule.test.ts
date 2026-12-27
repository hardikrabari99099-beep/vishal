import { describe, expect, it } from "vitest";
import {
  DEFAULT_FUNDING_PRODUCTS,
  PRODUCT_TYPES,
  computeAccountRiskSnapshot,
  normalizeConsistencyRulePct,
  normalizeFundingProductsConfig,
  resolveFundingProductSelection,
} from "@/lib/funding-products";

describe("Admin-configurable consistency rule", () => {
  it("normalizes 0/negative to 100 (disabled) and clamps 1–100", () => {
    expect(normalizeConsistencyRulePct(0)).toBe(100);
    expect(normalizeConsistencyRulePct(-10)).toBe(100);
    expect(normalizeConsistencyRulePct(40)).toBe(40);
    expect(normalizeConsistencyRulePct(45.4)).toBe(45);
    expect(normalizeConsistencyRulePct(150)).toBe(100);
    expect(normalizeConsistencyRulePct(undefined, 40)).toBe(40);
  });

  it("propagates consistency_rule_pct through funding product config and selection", () => {
    const cfg = normalizeFundingProductsConfig({
      ...DEFAULT_FUNDING_PRODUCTS,
      instant_funding: {
        ...DEFAULT_FUNDING_PRODUCTS.instant_funding,
        consistency_rule_pct: 35,
      },
      one_step: {
        ...DEFAULT_FUNDING_PRODUCTS.one_step,
        consistency_rule_pct: 45,
      },
    });
    expect(cfg.instant_funding.consistency_rule_pct).toBe(35);
    expect(cfg.one_step.consistency_rule_pct).toBe(45);

    const inst = resolveFundingProductSelection(cfg, {
      product_type: PRODUCT_TYPES.INSTANT,
      account_size: 100000,
      drawdown_mode: "intraday",
      payout_cycle: "biweekly",
    });
    expect(inst.ok).toBe(true);
    if (inst.ok) {
      expect(inst.rules.consistency_rule_pct).toBe(35);
    }

    const one = resolveFundingProductSelection(cfg, {
      product_type: PRODUCT_TYPES.ONE_STEP,
      account_size: 100000,
    });
    expect(one.ok).toBe(true);
    if (one.ok) {
      expect(one.rules.consistency_rule_pct).toBe(45);
    }
  });

  it("computes best-day share and gates payout eligibility when consistency cap is active", () => {
    const concentrated = computeAccountRiskSnapshot({
      account: {
        id: "inst-1",
        product_type: PRODUCT_TYPES.INSTANT,
        status: "Funded",
        starting_capital: 100000,
        balance: 110000,
        realized_pnl: 10000,
        buffer_pct: 3,
        profit_split: 80,
        consistency_rule_pct: 40,
      },
      trades: [
        { pnl: 8000, out: "2026-12-01T09:00:00Z" },
        { pnl: 2000, out: "2026-12-02T09:00:00Z" },
      ],
    });
    expect(concentrated.consistency_enforced).toBe(true);
    expect(concentrated.best_day_profit).toBe(8000);
    expect(concentrated.best_day_share_pct).toBe(80);
    expect(concentrated.consistency_ok).toBe(false);
    expect(concentrated.payout_eligible).toBe(false);

    const balanced = computeAccountRiskSnapshot({
      account: {
        id: "inst-2",
        product_type: PRODUCT_TYPES.INSTANT,
        status: "Funded",
        starting_capital: 100000,
        balance: 110000,
        realized_pnl: 10000,
        buffer_pct: 3,
        profit_split: 80,
        consistency_rule_pct: 40,
      },
      trades: [
        { pnl: 3500, out: "2026-12-01T09:00:00Z" },
        { pnl: 3500, out: "2026-12-02T09:00:00Z" },
        { pnl: 3000, out: "2026-12-03T09:00:00Z" },
      ],
    });
    expect(balanced.best_day_share_pct).toBe(35);
    expect(balanced.consistency_ok).toBe(true);
    expect(balanced.payout_eligible).toBe(true);
  });

  it("keeps Classic evaluation_risk consistency rule isolated from Instant Funding", () => {
    const instantSnap = computeAccountRiskSnapshot({
      account: {
        id: "inst-3",
        product_type: PRODUCT_TYPES.INSTANT,
        status: "Funded",
        starting_capital: 100000,
        balance: 110000,
        realized_pnl: 10000,
        consistency_rule_pct: 100,
      },
      trades: [{ pnl: 10000, out: "2026-12-01T09:00:00Z" }],
      evaluationRisk: { consistency_rule_pct: 30 },
    });
    expect(instantSnap.consistency_rule_pct).toBe(100);
    expect(instantSnap.consistency_enforced).toBe(false);
    expect(instantSnap.consistency_ok).toBe(true);

    const classicSnap = computeAccountRiskSnapshot({
      account: {
        id: "cls-1",
        product_type: PRODUCT_TYPES.CLASSIC,
        account_type: "Challenge",
        status: "Active",
        starting_capital: 100000,
        balance: 110000,
        realized_pnl: 10000,
      },
      trades: [{ pnl: 10000, out: "2026-12-01T09:00:00Z" }],
      evaluationRisk: { consistency_rule_pct: 30 },
    });
    expect(classicSnap.consistency_rule_pct).toBe(30);
    expect(classicSnap.consistency_enforced).toBe(true);
    expect(classicSnap.consistency_ok).toBe(false);
  });
});
