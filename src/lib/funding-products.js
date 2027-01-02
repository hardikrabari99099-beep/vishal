import { DEFAULT_PLANS } from "./default-plans";

export const PRODUCT_TYPES = {
  CLASSIC: "classic",
  INSTANT: "instant_funding",
  ONE_STEP: "one_step",
  ONE_STEP_FUNDED: "one_step_funded",
  TWO_STEP: "two_step",
  TWO_STEP_PHASE2: "two_step_phase2",
  TWO_STEP_FUNDED: "two_step_funded",
};

export const CHALLENGE_SIMULATED_CAPITAL = 100000;
export const POINTS_DIVISOR = 100;
export const MAX_CLASSIC_POINTS_TRADES_PER_DAY = 3;

export const INSTANT_ACCOUNT_SIZES = [
  50000, 100000, 200000, 300000, 500000, 1000000,
];
export const ONE_STEP_ACCOUNT_SIZES = [100000, 200000, 300000, 500000, 1000000];
export const TWO_STEP_ACCOUNT_SIZES = [
  50000, 100000, 200000, 300000, 500000, 1000000,
];
export const OPTION_SELLING_ADDON_PRICES = {
  50000: 599,
  100000: 1099,
  200000: 1699,
  300000: 2099,
  500000: 2999,
  1000000: 4699,
};

export function formatSizeLabel(size) {
  return `₹${Number(size || 0).toLocaleString("en-IN")}`;
}

export const DEFAULT_FUNDING_PRODUCTS = {
  id: "funding_products",
  instant_funding: {
    enabled: true,
    public_visible: true,
    name: "Instant Funding",
    tagline:
      "No evaluation phase. Get an active funded account immediately from day one.",
    daily_loss_limit_pct: 3,
    trailing_drawdown_pct: 5,
    drawdown_modes: ["intraday", "eod"],
    default_drawdown_mode: "intraday",
    buffer_pct: 3,
    breach_policy: "close_all_and_fail",
    trades_per_day: 0,
    consistency_rule_pct: 100,
    no_time_limit: true,
    payout_cycles: {
      biweekly: {
        id: "biweekly",
        label: "8-Day Payout",
        profit_split: 80,
        interval_days: 8,
      },
      monthly: {
        id: "monthly",
        label: "15-Day Payout",
        profit_split: 90,
        interval_days: 15,
      },
    },
    tiers: [
      {
        size: 50000,
        label: "₹50,000",
        intraday_price: 2499,
        eod_price: 2999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 100000,
        label: "₹1,00,000",
        intraday_price: 4499,
        eod_price: 5499,
        enabled: true,
        public_visible: true,
      },
      {
        size: 200000,
        label: "₹2,00,000",
        intraday_price: 8499,
        eod_price: 9999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 300000,
        label: "₹3,00,000",
        intraday_price: 12499,
        eod_price: 14999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 500000,
        label: "₹5,00,000",
        intraday_price: 19999,
        eod_price: 23999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 1000000,
        label: "₹10,00,000",
        intraday_price: 36999,
        eod_price: 42999,
        enabled: true,
        public_visible: true,
      },
    ],
  },
  one_step: {
    enabled: true,
    public_visible: true,
    name: "1-Step Challenge",
    tagline:
      "Single evaluation phase. 10% profit target, minimum 3 trading days, no maximum time limit.",
    profit_target_pct: 10,
    daily_loss_limit_pct: 3,
    overall_loss_limit_pct: 6,
    min_trading_days: 3,
    no_time_limit: true,
    profit_split: 80,
    auto_activate_funded: true,
    breach_policy: "close_all_and_fail",
    trades_per_day: 0,
    consistency_rule_pct: 100,
    tiers: [
      {
        size: 100000,
        label: "₹1,00,000",
        price: 2999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 200000,
        label: "₹2,00,000",
        price: 5499,
        enabled: true,
        public_visible: true,
      },
      {
        size: 300000,
        label: "₹3,00,000",
        price: 7999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 500000,
        label: "₹5,00,000",
        price: 12999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 1000000,
        label: "₹10,00,000",
        price: 24999,
        enabled: true,
        public_visible: true,
      },
    ],
  },
  two_step: {
    enabled: true,
    public_visible: true,
    name: "2-Step Challenge",
    tagline:
      "Two-phase evaluation: 8% Phase 1, then 5% Phase 2. 5% max daily loss, 10% max drawdown, no time limit.",
    phase1_profit_target_pct: 8,
    phase2_profit_target_pct: 5,
    daily_loss_limit_pct: 5,
    overall_loss_limit_pct: 10,
    min_trading_days: 3,
    no_time_limit: true,
    profit_split: 90,
    auto_activate_funded: true,
    breach_policy: "close_all_and_fail",
    trades_per_day: 0,
    consistency_rule_pct: 100,
    coupon_code: "FIRST10",
    coupon_discount_pct: 10,
    option_selling_addon_enabled: true,
    tiers: [
      {
        size: 50000,
        label: "₹50,000",
        short_label: "₹50K",
        badge: "Launch price",
        price: 999,
        discounted_price: 999,
        coupon_eligible: false,
        option_selling_price: 599,
        enabled: true,
        public_visible: true,
      },
      {
        size: 100000,
        label: "₹1,00,000",
        short_label: "₹1L",
        badge: "",
        price: 2499,
        discounted_price: 2249,
        coupon_eligible: true,
        option_selling_price: 1099,
        enabled: true,
        public_visible: true,
      },
      {
        size: 200000,
        label: "₹2,00,000",
        short_label: "₹2L",
        badge: "",
        price: 3699,
        discounted_price: 3329,
        coupon_eligible: true,
        option_selling_price: 1699,
        enabled: true,
        public_visible: true,
      },
      {
        size: 300000,
        label: "₹3,00,000",
        short_label: "₹3L",
        badge: "",
        price: 4999,
        discounted_price: 4499,
        coupon_eligible: true,
        option_selling_price: 2099,
        enabled: true,
        public_visible: true,
      },
      {
        size: 500000,
        label: "₹5,00,000",
        short_label: "₹5L",
        badge: "",
        price: 6999,
        discounted_price: 6299,
        coupon_eligible: true,
        option_selling_price: 2999,
        enabled: true,
        public_visible: true,
      },
      {
        size: 1000000,
        label: "₹10,00,000",
        short_label: "₹10L",
        badge: "",
        price: 11999,
        discounted_price: 10799,
        coupon_eligible: true,
        option_selling_price: 4699,
        enabled: true,
        public_visible: true,
      },
    ],
  },
  updated_at: "",
};

const n = (v, fb = 0) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : fb;
};

/**
 * Normalizes consistency cap percentage (0 or 100 = disabled / no cap; 1–99 = max single-day share %).
 * @param {any} v
 * @param {number} [fb]
 */
export function normalizeConsistencyRulePct(v, fb = 100) {
  const raw = n(v, fb);
  if (raw <= 0) return 100;
  return Math.max(1, Math.min(100, Math.round(raw)));
}

/**
 * @typedef {{
 *   size: number;
 *   label: string;
 *   intraday_price: number;
 *   eod_price: number;
 *   enabled: boolean;
 *   public_visible: boolean;
 * }} InstantTier
 *
 * @typedef {{
 *   size: number;
 *   label: string;
 *   price: number;
 *   enabled: boolean;
 *   public_visible: boolean;
 * }} OneStepTier
 *
 * @typedef {{
 *   size: number;
 *   label: string;
 *   short_label?: string;
 *   badge?: string;
 *   price: number;
 *   discounted_price?: number;
 *   coupon_eligible?: boolean;
 *   option_selling_price: number;
 *   enabled: boolean;
 *   public_visible: boolean;
 * }} TwoStepTier
 *
 * @typedef {{
 *   product_type?: string;
 *   account_size?: number;
 *   drawdown_mode?: string;
 *   payout_cycle?: string;
 *   option_selling_addon?: boolean;
 * }} FundingSelectionInput
 *
 * @typedef {{
 *   product_type: string;
 *   daily_loss_limit_pct: number;
 *   max_loss_limit: number;
 *   profit_split: number;
 *   profit_target_pct: number;
 *   phase1_profit_target_pct?: number;
 *   phase2_profit_target_pct?: number;
 *   phase?: number;
 *   min_trading_days: number;
 *   total_trading_days: number;
 *   no_time_limit: boolean;
 *   trades_per_day: number;
 *   consistency_rule_pct?: number;
 *   breach_policy: string;
 *   trailing_drawdown_pct?: number;
 *   drawdown_mode?: string;
 *   buffer_pct?: number;
 *   payout_cycle?: string;
 *   payout_interval_days?: number;
 *   overall_loss_limit_pct?: number;
 *   auto_activate_funded?: boolean;
 *   option_selling_enabled?: boolean;
 *   option_selling_addon_fee?: number;
 *   coupon_eligible?: boolean;
 * }} FundingSelectionRules
 *
 * @typedef {{
 *   account?: Record<string, any> | null;
 *   trades?: Array<Record<string, any>>;
 *   positions?: Array<Record<string, any>>;
 *   orders?: Array<Record<string, any>>;
 *   quoteMap?: Record<string, any>;
 *   evaluationRisk?: Record<string, any>;
 *   nowIso?: string;
 * }} RiskSnapshotInput
 */

/**
 * @param {any} [raw]
 */
export function normalizeFundingProductsConfig(raw) {
  /** @type {Record<string, any>} */
  const src = raw && typeof raw === "object" ? raw : {};
  const dInst = DEFAULT_FUNDING_PRODUCTS.instant_funding;
  /** @type {Record<string, any>} */
  const sInst =
    src.instant_funding && typeof src.instant_funding === "object"
      ? src.instant_funding
      : {};

  /** @type {Map<number, InstantTier>} */
  const instTierMap = new Map();
  for (const t of dInst.tiers) instTierMap.set(Number(t.size), { ...t });
  if (Array.isArray(sInst.tiers)) {
    for (const t of sInst.tiers) {
      const sz = Math.round(n(t?.size));
      if (!sz) continue;
      const base = instTierMap.get(sz) || {
        size: sz,
        label: formatSizeLabel(sz),
        intraday_price: 2499,
        eod_price: 2999,
        enabled: true,
        public_visible: true,
      };
      instTierMap.set(sz, {
        ...base,
        size: sz,
        label: String(t?.label || base.label || formatSizeLabel(sz)),
        intraday_price: Math.max(0, n(t?.intraday_price, base.intraday_price)),
        eod_price: Math.max(0, n(t?.eod_price, base.eod_price)),
        enabled: t?.enabled !== undefined ? Boolean(t.enabled) : base.enabled,
        public_visible:
          t?.public_visible !== undefined
            ? Boolean(t.public_visible)
            : base.public_visible,
      });
    }
  }

  const dCycles = dInst.payout_cycles;
  const sCycles =
    sInst.payout_cycles && typeof sInst.payout_cycles === "object"
      ? sInst.payout_cycles
      : {};

  const instant_funding = {
    ...dInst,
    ...sInst,
    enabled:
      sInst.enabled !== undefined ? Boolean(sInst.enabled) : dInst.enabled,
    public_visible:
      sInst.public_visible !== undefined
        ? Boolean(sInst.public_visible)
        : dInst.public_visible,
    daily_loss_limit_pct: Math.max(
      0.5,
      Math.min(25, n(sInst.daily_loss_limit_pct, dInst.daily_loss_limit_pct)),
    ),
    trailing_drawdown_pct: Math.max(
      0.5,
      Math.min(35, n(sInst.trailing_drawdown_pct, dInst.trailing_drawdown_pct)),
    ),
    buffer_pct: Math.max(
      0,
      Math.min(25, n(sInst.buffer_pct, dInst.buffer_pct)),
    ),
    trades_per_day: Math.max(
      0,
      Math.round(n(sInst.trades_per_day, dInst.trades_per_day)),
    ),
    consistency_rule_pct: normalizeConsistencyRulePct(
      sInst.consistency_rule_pct,
      dInst.consistency_rule_pct,
    ),
    breach_policy: ["close_all_and_fail", "cancel_and_fail"].includes(
      sInst.breach_policy,
    )
      ? sInst.breach_policy
      : dInst.breach_policy,
    payout_cycles: {
      biweekly: {
        ...dCycles.biweekly,
        ...(sCycles.biweekly || {}),
        id: "biweekly",
        label:
          !sCycles.biweekly?.label ||
          /bi-?weekly/i.test(String(sCycles.biweekly.label))
            ? dCycles.biweekly.label
            : sCycles.biweekly.label,
        profit_split: Math.max(
          50,
          Math.min(
            95,
            Math.round(
              n(sCycles.biweekly?.profit_split, dCycles.biweekly.profit_split),
            ),
          ),
        ),
        interval_days: Math.max(
          7,
          Math.round(
            (() => {
              const raw = n(
                sCycles.biweekly?.interval_days,
                dCycles.biweekly.interval_days,
              );
              return raw === 14 ? 8 : raw;
            })(),
          ),
        ),
      },
      monthly: {
        ...dCycles.monthly,
        ...(sCycles.monthly || {}),
        id: "monthly",
        label:
          !sCycles.monthly?.label ||
          /monthly/i.test(String(sCycles.monthly.label))
            ? dCycles.monthly.label
            : sCycles.monthly.label,
        profit_split: Math.max(
          50,
          Math.min(
            95,
            Math.round(
              n(sCycles.monthly?.profit_split, dCycles.monthly.profit_split),
            ),
          ),
        ),
        interval_days: Math.max(
          8,
          Math.round(
            (() => {
              const raw = n(
                sCycles.monthly?.interval_days,
                dCycles.monthly.interval_days,
              );
              return raw === 30 ? 15 : raw;
            })(),
          ),
        ),
      },
    },
    tiers: [...instTierMap.values()].sort((a, b) => a.size - b.size),
  };

  const dOne = DEFAULT_FUNDING_PRODUCTS.one_step;
  /** @type {Record<string, any>} */
  const sOne =
    src.one_step && typeof src.one_step === "object" ? src.one_step : {};

  /** @type {Map<number, OneStepTier>} */
  const oneTierMap = new Map();
  for (const t of dOne.tiers) oneTierMap.set(Number(t.size), { ...t });
  if (Array.isArray(sOne.tiers)) {
    for (const t of sOne.tiers) {
      const sz = Math.round(n(t?.size));
      if (!sz) continue;
      const base = oneTierMap.get(sz) || {
        size: sz,
        label: formatSizeLabel(sz),
        price: 2999,
        enabled: true,
        public_visible: true,
      };
      oneTierMap.set(sz, {
        ...base,
        size: sz,
        label: String(t?.label || base.label || formatSizeLabel(sz)),
        price: Math.max(0, n(t?.price, base.price)),
        enabled: t?.enabled !== undefined ? Boolean(t.enabled) : base.enabled,
        public_visible:
          t?.public_visible !== undefined
            ? Boolean(t.public_visible)
            : base.public_visible,
      });
    }
  }

  const one_step = {
    ...dOne,
    ...sOne,
    enabled: sOne.enabled !== undefined ? Boolean(sOne.enabled) : dOne.enabled,
    public_visible:
      sOne.public_visible !== undefined
        ? Boolean(sOne.public_visible)
        : dOne.public_visible,
    profit_target_pct: Math.max(
      1,
      Math.min(50, n(sOne.profit_target_pct, dOne.profit_target_pct)),
    ),
    daily_loss_limit_pct: Math.max(
      0.5,
      Math.min(25, n(sOne.daily_loss_limit_pct, dOne.daily_loss_limit_pct)),
    ),
    overall_loss_limit_pct: Math.max(
      1,
      Math.min(50, n(sOne.overall_loss_limit_pct, dOne.overall_loss_limit_pct)),
    ),
    min_trading_days: Math.max(
      0,
      Math.round(n(sOne.min_trading_days, dOne.min_trading_days)),
    ),
    no_time_limit:
      sOne.no_time_limit !== undefined
        ? Boolean(sOne.no_time_limit)
        : dOne.no_time_limit,
    profit_split: Math.max(
      50,
      Math.min(95, Math.round(n(sOne.profit_split, dOne.profit_split))),
    ),
    auto_activate_funded:
      sOne.auto_activate_funded !== undefined
        ? Boolean(sOne.auto_activate_funded)
        : dOne.auto_activate_funded,
    trades_per_day: Math.max(
      0,
      Math.round(n(sOne.trades_per_day, dOne.trades_per_day)),
    ),
    consistency_rule_pct: normalizeConsistencyRulePct(
      sOne.consistency_rule_pct,
      dOne.consistency_rule_pct,
    ),
    breach_policy: ["close_all_and_fail", "cancel_and_fail"].includes(
      sOne.breach_policy,
    )
      ? sOne.breach_policy
      : dOne.breach_policy,
    tiers: [...oneTierMap.values()].sort((a, b) => a.size - b.size),
  };

  const dTwo = DEFAULT_FUNDING_PRODUCTS.two_step;
  /** @type {Record<string, any>} */
  const sTwo =
    src.two_step && typeof src.two_step === "object" ? src.two_step : {};

  /** @type {Map<number, TwoStepTier>} */
  const twoTierMap = new Map();
  for (const t of dTwo.tiers) twoTierMap.set(Number(t.size), { ...t });
  if (Array.isArray(sTwo.tiers)) {
    for (const t of sTwo.tiers) {
      const sz = Math.round(n(t?.size));
      if (!sz) continue;
      const base = twoTierMap.get(sz) || {
        size: sz,
        label: formatSizeLabel(sz),
        short_label:
          sz >= 100000 ? `₹${sz / 100000}L` : `₹${Math.round(sz / 1000)}K`,
        badge: "",
        price: 2499,
        discounted_price: 2249,
        coupon_eligible: true,
        option_selling_price: OPTION_SELLING_ADDON_PRICES[sz] || 1099,
        enabled: true,
        public_visible: true,
      };
      const priceVal = Math.max(0, n(t?.price, base.price));
      const couponEligible =
        t?.coupon_eligible !== undefined
          ? Boolean(t.coupon_eligible)
          : base.coupon_eligible !== false;
      const discountPct = Math.max(
        0,
        Math.min(90, n(sTwo.coupon_discount_pct, dTwo.coupon_discount_pct)),
      );
      const computedDiscounted = couponEligible
        ? Math.max(0, Math.round(priceVal - (priceVal * discountPct) / 100))
        : priceVal;
      twoTierMap.set(sz, {
        ...base,
        size: sz,
        label: String(t?.label || base.label || formatSizeLabel(sz)),
        short_label: String(
          t?.short_label ||
            base.short_label ||
            (sz >= 100000 ? `₹${sz / 100000}L` : `₹${Math.round(sz / 1000)}K`),
        ),
        badge:
          t?.badge !== undefined ? String(t.badge || "") : base.badge || "",
        price: priceVal,
        discounted_price:
          t?.discounted_price !== undefined
            ? Math.max(0, n(t.discounted_price, computedDiscounted))
            : computedDiscounted,
        coupon_eligible: couponEligible,
        option_selling_price: Math.max(
          0,
          n(
            t?.option_selling_price,
            base.option_selling_price ?? OPTION_SELLING_ADDON_PRICES[sz] ?? 0,
          ),
        ),
        enabled: t?.enabled !== undefined ? Boolean(t.enabled) : base.enabled,
        public_visible:
          t?.public_visible !== undefined
            ? Boolean(t.public_visible)
            : base.public_visible,
      });
    }
  }

  const two_step = {
    ...dTwo,
    ...sTwo,
    enabled: sTwo.enabled !== undefined ? Boolean(sTwo.enabled) : dTwo.enabled,
    public_visible:
      sTwo.public_visible !== undefined
        ? Boolean(sTwo.public_visible)
        : dTwo.public_visible,
    phase1_profit_target_pct: Math.max(
      1,
      Math.min(
        50,
        n(sTwo.phase1_profit_target_pct, dTwo.phase1_profit_target_pct),
      ),
    ),
    phase2_profit_target_pct: Math.max(
      1,
      Math.min(
        50,
        n(sTwo.phase2_profit_target_pct, dTwo.phase2_profit_target_pct),
      ),
    ),
    daily_loss_limit_pct: Math.max(
      0.5,
      Math.min(25, n(sTwo.daily_loss_limit_pct, dTwo.daily_loss_limit_pct)),
    ),
    overall_loss_limit_pct: Math.max(
      1,
      Math.min(50, n(sTwo.overall_loss_limit_pct, dTwo.overall_loss_limit_pct)),
    ),
    min_trading_days: Math.max(
      0,
      Math.round(n(sTwo.min_trading_days, dTwo.min_trading_days)),
    ),
    no_time_limit:
      sTwo.no_time_limit !== undefined
        ? Boolean(sTwo.no_time_limit)
        : dTwo.no_time_limit,
    profit_split: Math.max(
      50,
      Math.min(95, Math.round(n(sTwo.profit_split, dTwo.profit_split))),
    ),
    auto_activate_funded:
      sTwo.auto_activate_funded !== undefined
        ? Boolean(sTwo.auto_activate_funded)
        : dTwo.auto_activate_funded,
    trades_per_day: Math.max(
      0,
      Math.round(n(sTwo.trades_per_day, dTwo.trades_per_day)),
    ),
    consistency_rule_pct: normalizeConsistencyRulePct(
      sTwo.consistency_rule_pct,
      dTwo.consistency_rule_pct,
    ),
    coupon_code:
      String(sTwo.coupon_code || dTwo.coupon_code || "FIRST10")
        .trim()
        .toUpperCase() || "FIRST10",
    coupon_discount_pct: Math.max(
      0,
      Math.min(90, n(sTwo.coupon_discount_pct, dTwo.coupon_discount_pct)),
    ),
    option_selling_addon_enabled:
      sTwo.option_selling_addon_enabled !== undefined
        ? Boolean(sTwo.option_selling_addon_enabled)
        : dTwo.option_selling_addon_enabled,
    breach_policy: ["close_all_and_fail", "cancel_and_fail"].includes(
      sTwo.breach_policy,
    )
      ? sTwo.breach_policy
      : dTwo.breach_policy,
    tiers: [...twoTierMap.values()].sort((a, b) => a.size - b.size),
  };

  return {
    id: "funding_products",
    instant_funding,
    one_step,
    two_step,
    updated_at: String(src.updated_at || ""),
  };
}

/**
 * @param {any} rawConfig
 * @param {FundingSelectionInput} [selection]
 * @returns {{ ok: false; error: string } | { ok: true; product_type: string; plan_id: string; plan_name: string; account_size: number; challenge_fee: number; drawdown_mode: string; payout_cycle: string; option_selling_enabled?: boolean; option_selling_addon_fee?: number; coupon_eligible?: boolean; rules: FundingSelectionRules }}
 */
export function resolveFundingProductSelection(rawConfig, selection = {}) {
  const cfg = normalizeFundingProductsConfig(rawConfig);
  const pType = String(selection.product_type || "").trim();
  const accountSize = Math.round(n(selection.account_size));

  if (pType === PRODUCT_TYPES.INSTANT) {
    const prod = cfg.instant_funding;
    if (!prod.enabled) {
      return { ok: false, error: "Instant Funding is currently disabled." };
    }
    const tier = prod.tiers.find((t) => Number(t.size) === accountSize);
    if (!tier || !tier.enabled) {
      return {
        ok: false,
        error: `Selected Instant Funding size (${formatSizeLabel(accountSize)}) is not available.`,
      };
    }
    const ddMode =
      String(
        selection.drawdown_mode || prod.default_drawdown_mode || "intraday",
      ).toLowerCase() === "eod"
        ? "eod"
        : "intraday";
    const cycleKey =
      String(selection.payout_cycle || "biweekly").toLowerCase() === "monthly"
        ? "monthly"
        : "biweekly";
    const cycleCfg =
      prod.payout_cycles[cycleKey] || prod.payout_cycles.biweekly;
    const price = ddMode === "eod" ? n(tier.eod_price) : n(tier.intraday_price);
    const ddLabel = ddMode === "eod" ? "EOD" : "Intraday";
    return {
      ok: true,
      product_type: PRODUCT_TYPES.INSTANT,
      plan_id: `instant-${tier.size}-${ddMode}-${cycleKey}`,
      plan_name: `Instant Funding ${tier.label} (${ddLabel})`,
      account_size: tier.size,
      challenge_fee: price,
      drawdown_mode: ddMode,
      payout_cycle: cycleKey,
      rules: {
        product_type: PRODUCT_TYPES.INSTANT,
        daily_loss_limit_pct: prod.daily_loss_limit_pct,
        trailing_drawdown_pct: prod.trailing_drawdown_pct,
        max_loss_limit: prod.trailing_drawdown_pct,
        drawdown_mode: ddMode,
        buffer_pct: prod.buffer_pct,
        payout_cycle: cycleKey,
        profit_split: cycleCfg.profit_split,
        payout_interval_days: cycleCfg.interval_days,
        profit_target_pct: 0,
        min_trading_days: 0,
        total_trading_days: 0,
        no_time_limit: true,
        trades_per_day: prod.trades_per_day,
        consistency_rule_pct: prod.consistency_rule_pct,
        breach_policy: prod.breach_policy,
      },
    };
  }

  if (pType === PRODUCT_TYPES.ONE_STEP) {
    const prod = cfg.one_step;
    if (!prod.enabled) {
      return { ok: false, error: "1-Step Challenge is currently disabled." };
    }
    const tier = prod.tiers.find((t) => Number(t.size) === accountSize);
    if (!tier || !tier.enabled) {
      return {
        ok: false,
        error: `Selected 1-Step Challenge size (${formatSizeLabel(accountSize)}) is not available.`,
      };
    }
    return {
      ok: true,
      product_type: PRODUCT_TYPES.ONE_STEP,
      plan_id: `one-step-${tier.size}`,
      plan_name: `1-Step Challenge ${tier.label}`,
      account_size: tier.size,
      challenge_fee: n(tier.price),
      drawdown_mode: "fixed",
      payout_cycle: "standard",
      rules: {
        product_type: PRODUCT_TYPES.ONE_STEP,
        profit_target_pct: prod.profit_target_pct,
        daily_loss_limit_pct: prod.daily_loss_limit_pct,
        max_loss_limit: prod.overall_loss_limit_pct,
        overall_loss_limit_pct: prod.overall_loss_limit_pct,
        min_trading_days: prod.min_trading_days,
        total_trading_days: 0,
        no_time_limit: Boolean(prod.no_time_limit),
        profit_split: prod.profit_split,
        auto_activate_funded: Boolean(prod.auto_activate_funded),
        trades_per_day: prod.trades_per_day,
        consistency_rule_pct: prod.consistency_rule_pct,
        breach_policy: prod.breach_policy,
      },
    };
  }

  if (pType === PRODUCT_TYPES.TWO_STEP) {
    const prod = cfg.two_step;
    if (!prod.enabled) {
      return { ok: false, error: "2-Step Challenge is currently disabled." };
    }
    const tier = prod.tiers.find((t) => Number(t.size) === accountSize);
    if (!tier || !tier.enabled) {
      return {
        ok: false,
        error: `Selected 2-Step Challenge size (${formatSizeLabel(accountSize)}) is not available.`,
      };
    }
    const wantOptionSelling =
      Boolean(selection.option_selling_addon) &&
      Boolean(prod.option_selling_addon_enabled);
    const addonFee = wantOptionSelling ? n(tier.option_selling_price, 0) : 0;
    const baseFee = n(tier.price);
    return {
      ok: true,
      product_type: PRODUCT_TYPES.TWO_STEP,
      plan_id: wantOptionSelling
        ? `two-step-${tier.size}-os`
        : `two-step-${tier.size}`,
      plan_name: wantOptionSelling
        ? `2-Step Challenge ${tier.label} + Option Selling`
        : `2-Step Challenge ${tier.label}`,
      account_size: tier.size,
      challenge_fee: baseFee + addonFee,
      drawdown_mode: "fixed",
      payout_cycle: "standard",
      option_selling_enabled: wantOptionSelling,
      option_selling_addon_fee: addonFee,
      coupon_eligible: tier.coupon_eligible !== false,
      rules: {
        product_type: PRODUCT_TYPES.TWO_STEP,
        phase: 1,
        profit_target_pct: prod.phase1_profit_target_pct,
        phase1_profit_target_pct: prod.phase1_profit_target_pct,
        phase2_profit_target_pct: prod.phase2_profit_target_pct,
        daily_loss_limit_pct: prod.daily_loss_limit_pct,
        max_loss_limit: prod.overall_loss_limit_pct,
        overall_loss_limit_pct: prod.overall_loss_limit_pct,
        min_trading_days: prod.min_trading_days,
        total_trading_days: 0,
        no_time_limit: Boolean(prod.no_time_limit),
        profit_split: prod.profit_split,
        auto_activate_funded: Boolean(prod.auto_activate_funded),
        trades_per_day: prod.trades_per_day,
        consistency_rule_pct: prod.consistency_rule_pct,
        breach_policy: prod.breach_policy,
        option_selling_enabled: wantOptionSelling,
        option_selling_addon_fee: addonFee,
        coupon_eligible: tier.coupon_eligible !== false,
      },
    };
  }

  return { ok: false, error: "Unsupported product type" };
}

export function getAccountProductType(acct) {
  const t = String(acct?.product_type || "").trim();
  if (
    t === PRODUCT_TYPES.INSTANT ||
    t === PRODUCT_TYPES.ONE_STEP ||
    t === PRODUCT_TYPES.ONE_STEP_FUNDED ||
    t === PRODUCT_TYPES.TWO_STEP ||
    t === PRODUCT_TYPES.TWO_STEP_PHASE2 ||
    t === PRODUCT_TYPES.TWO_STEP_FUNDED
  ) {
    return t;
  }
  return PRODUCT_TYPES.CLASSIC;
}

export function isClassicProduct(acct) {
  return getAccountProductType(acct) === PRODUCT_TYPES.CLASSIC;
}

export function getIstDateKey(value) {
  const d = value ? new Date(value) : new Date();
  if (Number.isNaN(d.getTime())) {
    return (
      String(value || "").slice(0, 10) || new Date().toISOString().slice(0, 10)
    );
  }
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function productBadgeLabel(acct) {
  const p = getAccountProductType(acct);
  if (p === PRODUCT_TYPES.INSTANT) {
    const mode = String(acct?.drawdown_mode || "intraday").toUpperCase();
    return `Instant Funding · ${mode}`;
  }
  if (p === PRODUCT_TYPES.ONE_STEP) return "1-Step Challenge";
  if (p === PRODUCT_TYPES.ONE_STEP_FUNDED) return "1-Step Funded";
  if (p === PRODUCT_TYPES.TWO_STEP) return "2-Step · Phase 1";
  if (p === PRODUCT_TYPES.TWO_STEP_PHASE2) return "2-Step · Phase 2";
  if (p === PRODUCT_TYPES.TWO_STEP_FUNDED) return "2-Step Funded";
  return acct?.account_type || "Challenge";
}

/**
 * Computes raw price points for a closed trade (independent of lot size, qty, or rupee P&L).
 * Example: BUY at 25240, SELL at 25250 => +10 pts regardless of qty/amount.
 * @param {any} trade
 */
export function computeTradePoints(trade) {
  if (!trade || typeof trade !== "object") return 0;
  const entry = Number(trade.entry);
  const exit = Number(trade.exit);
  if (
    !Number.isFinite(entry) ||
    !Number.isFinite(exit) ||
    entry <= 0 ||
    exit <= 0
  ) {
    return 0;
  }
  const side = String(trade.side || "BUY").toUpperCase();
  const diff =
    side === "SELL" || side === "SHORT" ? entry - exit : exit - entry;
  const pts = +diff.toFixed(2);
  return pts === 0 ? 0 : pts;
}

/**
 * Formats a numeric points value cleanly (strips unnecessary trailing .00).
 * @param {any} value
 * @param {{ signed?: boolean }} [opts]
 */
export function formatPoints(value, opts = {}) {
  const v = Number(value);
  const safe = Number.isFinite(v) ? +v.toFixed(2) : 0;
  const abs = Math.abs(safe);
  const formatted = Number.isInteger(abs)
    ? abs.toLocaleString("en-IN")
    : abs.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  if (opts.signed) {
    return safe > 0 ? `+${formatted}` : safe < 0 ? `−${formatted}` : "0";
  }
  return safe < 0 ? `−${formatted}` : formatted;
}

/**
 * Resolves the point target (e.g. 550, 650, 750, 900, 1000) for a Classic Challenge account.
 * Returns 0 for Instant, 1-Step, 2-Step, Funded accounts, or explicit %-override Classic accounts.
 * @param {any} acct
 */
export function resolveClassicTargetPoints(acct) {
  if (!acct || typeof acct !== "object") return 0;
  if (!isClassicProduct(acct)) return 0;
  if (String(acct.account_type || "Challenge").toLowerCase() === "funded") {
    return 0;
  }
  const explicit = Number(acct.profit_target_points);
  if (Number.isFinite(explicit) && explicit > 0) {
    return Math.round(explicit);
  }
  if (acct.profit_target_points === 0) return 0;
  if (acct.custom_rules_override && Number(acct.profit_target_pct || 0) > 0) {
    return 0;
  }
  const planId = String(acct.plan_id || "")
    .trim()
    .toLowerCase();
  if (planId) {
    const byId = DEFAULT_PLANS.find(
      (p) => String(p.id || "").toLowerCase() === planId,
    );
    if (byId && Number(byId.profit_target_points) > 0) {
      return Math.round(Number(byId.profit_target_points));
    }
  }
  const planName = String(acct.plan_name || "")
    .trim()
    .toLowerCase();
  if (planName) {
    const byName = DEFAULT_PLANS.find((p) => {
      const nLower = String(p.name || "").toLowerCase();
      return (
        planName === nLower ||
        planName === `indifunded ${nLower}` ||
        new RegExp(`\\b${nLower}\\b`).test(planName)
      );
    });
    if (byName && Number(byName.profit_target_points) > 0) {
      return Math.round(Number(byName.profit_target_points));
    }
  }
  return 0;
}

/**
 * Computes Classic Challenge point-target progress from closed trades (or persisted points_earned).
 * @param {any} acct
 * @param {Array<Record<string, any>> | undefined} [trades]
 */
export function computeAccountPointsStats(acct, trades) {
  const targetPoints = resolveClassicTargetPoints(acct);
  const isPointsMode = targetPoints > 0;
  const hasTradesArray = Array.isArray(trades);
  const earnedPoints = hasTradesArray
    ? +trades.reduce((sum, t) => sum + computeTradePoints(t), 0).toFixed(2)
    : Number.isFinite(Number(acct?.points_earned))
      ? +Number(acct.points_earned).toFixed(2)
      : 0;
  const remainingPoints =
    targetPoints > 0
      ? Math.max(0, +(targetPoints - earnedPoints).toFixed(2))
      : 0;
  const progressPct =
    targetPoints > 0
      ? Math.max(
          0,
          Math.min(100, +((earnedPoints / targetPoints) * 100).toFixed(2)),
        )
      : 0;
  const targetReached = isPointsMode && earnedPoints >= targetPoints - 0.001;

  return {
    isPointsMode,
    targetPoints,
    earnedPoints,
    remainingPoints,
    progressPct,
    targetReached,
  };
}

/**
 * Resolves the effective max trades per IST day for an account.
 * Classic Points Challenge accounts are strictly capped at MAX_CLASSIC_POINTS_TRADES_PER_DAY (3).
 * @param {any} acct
 * @param {Record<string, any>} [evaluationRisk]
 */
export function resolveAccountMaxTradesPerDay(acct, evaluationRisk = {}) {
  if (!acct || typeof acct !== "object") return 0;
  if (resolveClassicTargetPoints(acct) > 0) {
    const configured = Number(acct.trades_per_day);
    if (Number.isFinite(configured) && configured > 0) {
      return Math.min(
        Math.round(configured),
        MAX_CLASSIC_POINTS_TRADES_PER_DAY,
      );
    }
    return MAX_CLASSIC_POINTS_TRADES_PER_DAY;
  }
  if (isClassicProduct(acct)) {
    const val = Number(
      acct.trades_per_day ?? evaluationRisk?.trades_per_day ?? 5,
    );
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 5;
  }
  const val = Number(acct.trades_per_day ?? 0);
  return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
}

/**
 * Counts round-trip trades used on the given IST day (closed trades + open positions opened today + pending entry orders placed today).
 * Closing an existing position never counts as an extra trade beyond its round-trip.
 * @param {{ trades?: Array<Record<string, any>>; positions?: Array<Record<string, any>>; orders?: Array<Record<string, any>>; dayKey?: string; nowIso?: string }} [input]
 */
export function countTradesUsedOnDay({
  trades = [],
  positions = [],
  orders = [],
  dayKey,
  nowIso,
} = {}) {
  const targetDay = dayKey || getIstDateKey(nowIso || new Date().toISOString());
  const closedToday = (trades || []).filter(
    (t) => getIstDateKey(t?.out || t?.created_at || t?.in) === targetDay,
  ).length;
  const openToday = (positions || []).filter(
    (p) =>
      Number(p?.qty || 0) !== 0 &&
      getIstDateKey(p?.created_at || p?.updated_at) === targetDay,
  ).length;
  const pendingEntriesToday = (orders || []).filter(
    (o) =>
      String(o?.status || "") === "Pending" &&
      getIstDateKey(o?.created_at || o?.date) === targetDay,
  ).length;
  return {
    dayKey: targetDay,
    closedToday,
    openToday,
    pendingEntriesToday,
    totalUsed: closedToday + openToday + pendingEntriesToday,
  };
}

/**
 * Pure risk & metrics snapshot for any account (Classic, Instant Funding, 1-Step, 1-Step Funded).
 * Works identically on server (with live quote map) and frontend UI.
 * @param {RiskSnapshotInput} [input]
 */
export function computeAccountRiskSnapshot({
  account,
  trades,
  positions = [],
  orders = [],
  quoteMap = {},
  evaluationRisk = {},
  nowIso,
} = {}) {
  const acct = account || {};
  const tradeList = Array.isArray(trades) ? trades : [];
  const pointsStats = computeAccountPointsStats(acct, trades);
  const productType = getAccountProductType(acct);
  const currentIso = nowIso || new Date().toISOString();
  const todayKey = getIstDateKey(currentIso);

  const startingCapital = n(acct.starting_capital, n(acct.balance, 0));
  const currentBalance = n(acct.balance, startingCapital);
  const openPositions = (positions || []).filter(
    (p) => Number(p?.qty || 0) !== 0,
  );

  let openPnl = 0;
  let feedMissing = false;
  for (const pos of openPositions) {
    const sym = String(pos.symbol || "").toUpperCase();
    const q = quoteMap[sym];
    const liveLtp = q && typeof q === "object" ? Number(q.ltp) : Number(q);
    if (
      openPositions.length > 0 &&
      !(Number.isFinite(liveLtp) && liveLtp > 0)
    ) {
      feedMissing = true;
    }
    const price =
      Number.isFinite(liveLtp) && liveLtp > 0 ? liveLtp : n(pos.avg, 0);
    const qty = Number(pos.qty || 0);
    const diff = qty > 0 ? price - n(pos.avg, 0) : n(pos.avg, 0) - price;
    openPnl += diff * Math.abs(qty);
  }
  openPnl = +openPnl.toFixed(2);
  const currentEquity = +(currentBalance + openPnl).toFixed(2);
  const closedPnl = n(
    acct.realized_pnl,
    +(currentBalance - startingCapital).toFixed(2),
  );

  // Trading days & profitable days derived from closed trades + executed orders
  const dayPnlMap = new Map();
  const tradedDateSet = new Set();
  for (const o of orders || []) {
    if (String(o.status || "") === "Cancelled") continue;
    const dk = getIstDateKey(o.created_at || o.date);
    if (dk) tradedDateSet.add(dk);
  }
  for (const t of tradeList) {
    const dk = getIstDateKey(t.out || t.created_at || t.in);
    if (dk) {
      tradedDateSet.add(dk);
      dayPnlMap.set(dk, (dayPnlMap.get(dk) || 0) + n(t.pnl, 0));
    }
  }

  const computedDays = tradedDateSet.size;
  const tradingDaysDone = Math.max(
    computedDays,
    acct.trading_days_done != null
      ? Math.round(n(acct.trading_days_done, 0))
      : 0,
  );
  const profitableDaysDone = [...dayPnlMap.values()].filter(
    (v) => v > 0,
  ).length;
  const bestDayProfit = +Math.max(0, ...dayPnlMap.values()).toFixed(2);

  // Daily starting balance & daily loss
  const storedDay = String(acct.current_trading_day || "");
  const dailyStartingBalance =
    acct.daily_starting_balance != null &&
    (!storedDay || storedDay === todayKey)
      ? n(acct.daily_starting_balance, currentBalance)
      : currentBalance;

  const dailyLoss = Math.max(
    0,
    +(dailyStartingBalance - currentEquity).toFixed(2),
  );
  const dailyLossLimitPct =
    productType === PRODUCT_TYPES.CLASSIC ||
    productType === PRODUCT_TYPES.TWO_STEP ||
    productType === PRODUCT_TYPES.TWO_STEP_PHASE2 ||
    productType === PRODUCT_TYPES.TWO_STEP_FUNDED
      ? n(acct.daily_loss_limit_pct, n(evaluationRisk.daily_loss_limit_pct, 5))
      : n(acct.daily_loss_limit_pct, 3);
  const dailyLossLimitAmt = +(
    (dailyStartingBalance * dailyLossLimitPct) /
    100
  ).toFixed(2);
  const dailyLossFloor = +(dailyStartingBalance - dailyLossLimitAmt).toFixed(2);
  const dailyLossRoom = Math.max(
    0,
    +(currentEquity - dailyLossFloor).toFixed(2),
  );

  // Highest recorded equity & drawdown model
  const drawdownMode =
    productType === PRODUCT_TYPES.INSTANT
      ? String(acct.drawdown_mode || "intraday").toLowerCase() === "eod"
        ? "eod"
        : "intraday"
      : "fixed";

  const prevHigh = n(
    acct.highest_recorded_equity,
    Math.max(startingCapital, currentBalance),
  );
  const prevEodWatermark = n(
    acct.eod_high_watermark,
    Math.max(startingCapital, currentBalance),
  );
  const prevIntradayPeak = n(
    acct.intraday_peak_equity,
    Math.max(prevHigh, currentEquity),
  );

  const intradayPeakEquity = Math.max(prevIntradayPeak, currentEquity);
  const highestRecordedEquity =
    drawdownMode === "intraday"
      ? Math.max(prevHigh, currentEquity)
      : prevEodWatermark;

  const trailingDrawdownPct = n(
    acct.trailing_drawdown_pct,
    n(
      acct.max_loss_limit,
      productType === PRODUCT_TYPES.INSTANT
        ? 5
        : productType === PRODUCT_TYPES.TWO_STEP ||
            productType === PRODUCT_TYPES.TWO_STEP_PHASE2 ||
            productType === PRODUCT_TYPES.TWO_STEP_FUNDED
          ? 10
          : 6,
    ),
  );
  const maxLossLimitPct =
    productType === PRODUCT_TYPES.INSTANT
      ? trailingDrawdownPct
      : productType === PRODUCT_TYPES.ONE_STEP ||
          productType === PRODUCT_TYPES.ONE_STEP_FUNDED
        ? n(acct.max_loss_limit, n(acct.overall_loss_limit_pct, 6))
        : productType === PRODUCT_TYPES.TWO_STEP ||
            productType === PRODUCT_TYPES.TWO_STEP_PHASE2 ||
            productType === PRODUCT_TYPES.TWO_STEP_FUNDED
          ? n(acct.max_loss_limit, n(acct.overall_loss_limit_pct, 10))
          : n(acct.max_loss_limit, n(evaluationRisk.max_loss_limit, 20));

  let trailingDrawdownFloor = 0;
  let overallDrawdown = Math.max(
    0,
    +(startingCapital - currentEquity).toFixed(2),
  );

  if (productType === PRODUCT_TYPES.INSTANT) {
    const watermark =
      drawdownMode === "eod" ? prevEodWatermark : highestRecordedEquity;
    trailingDrawdownFloor = +(
      watermark *
      (1 - trailingDrawdownPct / 100)
    ).toFixed(2);
    overallDrawdown = Math.max(0, +(watermark - currentEquity).toFixed(2));
  } else {
    trailingDrawdownFloor = +(
      startingCapital *
      (1 - maxLossLimitPct / 100)
    ).toFixed(2);
    overallDrawdown = Math.max(
      0,
      +(startingCapital - currentEquity).toFixed(2),
    );
  }
  const overallLossRoom = Math.max(
    0,
    +(currentEquity - trailingDrawdownFloor).toFixed(2),
  );

  // Profit target & progress
  const profitTargetPct =
    productType === PRODUCT_TYPES.INSTANT ||
    productType === PRODUCT_TYPES.ONE_STEP_FUNDED ||
    productType === PRODUCT_TYPES.TWO_STEP_FUNDED
      ? 0
      : productType === PRODUCT_TYPES.ONE_STEP
        ? n(acct.profit_target_pct, 10)
        : productType === PRODUCT_TYPES.TWO_STEP
          ? n(acct.profit_target_pct, 8)
          : productType === PRODUCT_TYPES.TWO_STEP_PHASE2
            ? n(acct.profit_target_pct, 5)
            : n(acct.profit_target_pct, n(evaluationRisk.profit_target_pct, 8));
  const profitTargetAmt = +((startingCapital * profitTargetPct) / 100).toFixed(
    2,
  );
  const netProfit = +(currentEquity - startingCapital).toFixed(2);
  const profitTargetProgressPct =
    profitTargetAmt > 0
      ? Math.max(
          0,
          Math.min(100, +((netProfit / profitTargetAmt) * 100).toFixed(2)),
        )
      : 0;

  // Buffer & payout eligibility
  const bufferPct =
    productType === PRODUCT_TYPES.INSTANT ? n(acct.buffer_pct, 3) : 0;
  const bufferAmount = +((startingCapital * bufferPct) / 100).toFixed(2);
  const bufferProgressPct =
    bufferAmount > 0
      ? Math.max(
          0,
          Math.min(
            100,
            +((Math.max(0, closedPnl) / bufferAmount) * 100).toFixed(2),
          ),
        )
      : 100;
  const bufferSatisfied = bufferAmount <= 0 || closedPnl > bufferAmount;

  const profitSplit =
    productType === PRODUCT_TYPES.CLASSIC
      ? Math.round(n(acct.profit_split, n(evaluationRisk.profit_split, 70)))
      : productType === PRODUCT_TYPES.TWO_STEP ||
          productType === PRODUCT_TYPES.TWO_STEP_PHASE2 ||
          productType === PRODUCT_TYPES.TWO_STEP_FUNDED
        ? Math.round(n(acct.profit_split, 90))
        : Math.round(n(acct.profit_split, 80));

  const eligibleProfitBase =
    productType === PRODUCT_TYPES.INSTANT
      ? Math.max(0, +(closedPnl - bufferAmount).toFixed(2))
      : Math.max(0, closedPnl);
  const withdrawableProfit = +(
    (eligibleProfitBase * profitSplit) /
    100
  ).toFixed(2);

  const consistencyRulePct =
    productType === PRODUCT_TYPES.CLASSIC
      ? normalizeConsistencyRulePct(
          acct.consistency_rule_pct ?? evaluationRisk.consistency_rule_pct,
          100,
        )
      : normalizeConsistencyRulePct(acct.consistency_rule_pct, 100);
  const consistencyEnforced =
    consistencyRulePct > 0 && consistencyRulePct < 100;
  const totalProfitForConsistency = Math.max(closedPnl, netProfit);
  const bestDaySharePct =
    totalProfitForConsistency > 0 && bestDayProfit > 0
      ? Math.round((bestDayProfit / totalProfitForConsistency) * 100)
      : 0;
  const consistencyOk =
    !consistencyEnforced ||
    totalProfitForConsistency <= 0 ||
    bestDaySharePct <= consistencyRulePct;

  const isFunded =
    String(acct.status || "") === "Funded" || acct.account_type === "Funded";
  const payoutCycle = String(
    acct.payout_cycle ||
      (productType === PRODUCT_TYPES.INSTANT ? "biweekly" : "standard"),
  );
  const payoutIntervalDays =
    payoutCycle === "monthly" ? 15 : payoutCycle === "biweekly" ? 8 : 0;
  const payoutEligible =
    isFunded &&
    String(acct.status || "") !== "Failed" &&
    withdrawableProfit > 0 &&
    bufferSatisfied &&
    consistencyOk;

  const minTradingDays =
    productType === PRODUCT_TYPES.INSTANT ||
    productType === PRODUCT_TYPES.ONE_STEP_FUNDED ||
    productType === PRODUCT_TYPES.TWO_STEP_FUNDED
      ? 0
      : productType === PRODUCT_TYPES.ONE_STEP ||
          productType === PRODUCT_TYPES.TWO_STEP ||
          productType === PRODUCT_TYPES.TWO_STEP_PHASE2
        ? Math.round(n(acct.min_trading_days, 3))
        : Math.round(
            n(acct.min_trading_days, n(evaluationRisk.min_trading_days, 10)),
          );

  const maxTradesPerDay = resolveAccountMaxTradesPerDay(acct, evaluationRisk);
  const dailyTradeUsage = countTradesUsedOnDay({
    trades: tradeList,
    positions: openPositions,
    orders,
    dayKey: todayKey,
  });
  const tradesTodayUsed = pointsStats.isPointsMode
    ? dailyTradeUsage.totalUsed
    : (orders || []).filter(
        (o) =>
          String(o?.status || "") !== "Cancelled" &&
          getIstDateKey(o?.created_at || o?.date) === todayKey,
      ).length;
  const tradesTodayRemaining =
    maxTradesPerDay > 0 ? Math.max(0, maxTradesPerDay - tradesTodayUsed) : null;

  return {
    product_type: productType,
    drawdown_mode: drawdownMode,
    payout_cycle: payoutCycle,
    payout_interval_days: payoutIntervalDays,
    starting_capital: startingCapital,
    current_balance: currentBalance,
    current_equity: currentEquity,
    open_pnl: openPnl,
    closed_pnl: closedPnl,
    net_profit: netProfit,
    daily_starting_balance: dailyStartingBalance,
    daily_loss: dailyLoss,
    daily_loss_limit_pct: dailyLossLimitPct,
    daily_loss_limit_amt: dailyLossLimitAmt,
    daily_loss_floor: dailyLossFloor,
    daily_loss_room: dailyLossRoom,
    overall_drawdown: overallDrawdown,
    trailing_drawdown_pct: trailingDrawdownPct,
    max_loss_limit_pct: maxLossLimitPct,
    highest_recorded_equity: highestRecordedEquity,
    eod_high_watermark: prevEodWatermark,
    intraday_peak_equity: intradayPeakEquity,
    trailing_drawdown_floor: trailingDrawdownFloor,
    overall_loss_room: overallLossRoom,
    profit_target_pct: profitTargetPct,
    profit_target_amt: profitTargetAmt,
    profit_target_progress_pct: profitTargetProgressPct,
    is_classic_points_mode: pointsStats.isPointsMode,
    profit_target_points: pointsStats.targetPoints,
    points_earned: pointsStats.earnedPoints,
    points_remaining: pointsStats.remainingPoints,
    points_progress_pct: pointsStats.progressPct,
    points_target_reached: pointsStats.targetReached,
    max_trades_per_day: maxTradesPerDay,
    trades_today_used: tradesTodayUsed,
    trades_today_remaining: tradesTodayRemaining,
    trades_closed_today: dailyTradeUsage.closedToday,
    min_trading_days: minTradingDays,
    trading_days: tradingDaysDone,
    profitable_days: profitableDaysDone,
    best_day_profit: bestDayProfit,
    best_day_share_pct: bestDaySharePct,
    consistency_rule_pct: consistencyRulePct,
    consistency_enforced: consistencyEnforced,
    consistency_ok: consistencyOk,
    buffer_pct: bufferPct,
    buffer_amount: bufferAmount,
    buffer_progress_pct: bufferProgressPct,
    buffer_satisfied: bufferSatisfied,
    profit_split: profitSplit,
    withdrawable_profit: withdrawableProfit,
    payout_eligible: payoutEligible,
    feed_missing: feedMissing,
    open_positions_count: openPositions.length,
    today_key: todayKey,
  };
}
