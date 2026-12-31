import { describe, expect, it } from "vitest";
import {
  PRODUCT_TYPES,
  computeAccountPointsStats,
  computeAccountRiskSnapshot,
  computeTradePoints,
  formatPoints,
  resolveClassicTargetPoints,
} from "@/lib/funding-products";

describe("Classic Challenge point-target calculation", () => {
  it("counts raw price difference per closed trade independent of quantity", () => {
    expect(
      computeTradePoints({ side: "BUY", entry: 1200, exit: 1250, qty: 1 }),
    ).toBe(50);
    expect(
      computeTradePoints({ side: "BUY", entry: 1200, exit: 1250, qty: 100 }),
    ).toBe(50);
    expect(
      computeTradePoints({ side: "BUY", entry: 1200, exit: 1180, qty: 50 }),
    ).toBe(-20);
    expect(
      computeTradePoints({ side: "SELL", entry: 1250, exit: 1200, qty: 25 }),
    ).toBe(50);
    expect(
      computeTradePoints({ side: "SELL", entry: 1200, exit: 1230.25, qty: 10 }),
    ).toBe(-30.25);
    expect(computeTradePoints({ side: "BUY", entry: 0, exit: 1250 })).toBe(0);
  });

  it("formats signed and unsigned point values cleanly", () => {
    expect(formatPoints(50, { signed: true })).toBe("+50");
    expect(formatPoints(-20, { signed: true })).toBe("−20");
    expect(formatPoints(0, { signed: true })).toBe("0");
    expect(formatPoints(550)).toBe("550");
    expect(formatPoints(12.5, { signed: true })).toBe("+12.50");
  });

  it("resolves point targets for Classic Challenge accounts only", () => {
    expect(
      resolveClassicTargetPoints({
        product_type: PRODUCT_TYPES.CLASSIC,
        account_type: "Challenge",
        plan_id: "plan-starter",
        plan_name: "Starter",
      }),
    ).toBe(550);
    expect(
      resolveClassicTargetPoints({
        product_type: PRODUCT_TYPES.CLASSIC,
        account_type: "Challenge",
        plan_id: "custom-plan",
        plan_name: "Custom Classic",
        profit_target_points: 720,
      }),
    ).toBe(720);
    expect(
      resolveClassicTargetPoints({
        product_type: PRODUCT_TYPES.CLASSIC,
        account_type: "Funded",
        plan_id: "plan-starter",
      }),
    ).toBe(0);
    expect(
      resolveClassicTargetPoints({
        product_type: PRODUCT_TYPES.INSTANT,
        account_type: "Funded",
        plan_id: "instant-100000-intraday-biweekly",
      }),
    ).toBe(0);
    expect(
      resolveClassicTargetPoints({
        product_type: PRODUCT_TYPES.ONE_STEP,
        account_type: "Challenge",
        plan_id: "one-step-100000",
      }),
    ).toBe(0);
    expect(
      resolveClassicTargetPoints({
        product_type: PRODUCT_TYPES.CLASSIC,
        account_type: "Challenge",
        plan_id: "plan-starter",
        profit_target_points: 0,
        profit_target_pct: 10,
      }),
    ).toBe(0);
  });

  it("computes point progress, remaining points, and target completion", () => {
    const starter = {
      product_type: PRODUCT_TYPES.CLASSIC,
      account_type: "Challenge",
      plan_id: "plan-starter",
      plan_name: "Starter",
      starting_capital: 100000,
      balance: 100000,
    };

    const stats = computeAccountPointsStats(starter, [
      { side: "BUY", entry: 1200, exit: 1250, qty: 10 }, // +50
      { side: "SELL", entry: 1500, exit: 1400, qty: 5 }, // +100
      { side: "BUY", entry: 900, exit: 880, qty: 20 }, // -20
    ]);
    expect(stats.isPointsMode).toBe(true);
    expect(stats.targetPoints).toBe(550);
    expect(stats.earnedPoints).toBe(130);
    expect(stats.remainingPoints).toBe(420);
    expect(stats.progressPct).toBeCloseTo((130 / 550) * 100, 1);
    expect(stats.targetReached).toBe(false);

    const passedSnap = computeAccountRiskSnapshot({
      account: starter,
      trades: [
        { side: "BUY", entry: 1000, exit: 1300, qty: 1 }, // +300
        { side: "SELL", entry: 2000, exit: 1750, qty: 1 }, // +250
      ],
    });
    expect(passedSnap.is_classic_points_mode).toBe(true);
    expect(passedSnap.points_earned).toBe(550);
    expect(passedSnap.points_remaining).toBe(0);
    expect(passedSnap.points_progress_pct).toBe(100);
    expect(passedSnap.points_target_reached).toBe(true);

    // Persisted fallback when trades array is omitted (dashboard/list view)
    const persistedSnap = computeAccountRiskSnapshot({
      account: { ...starter, points_earned: 275 },
    });
    expect(persistedSnap.points_earned).toBe(275);
    expect(persistedSnap.points_remaining).toBe(275);
    expect(persistedSnap.points_progress_pct).toBe(50);

    // Passing empty trades array explicitly uses 0 instead of stale persisted value
    const freshSnap = computeAccountRiskSnapshot({
      account: { ...starter, points_earned: 275 },
      trades: [],
    });
    expect(freshSnap.points_earned).toBe(0);
    expect(freshSnap.points_remaining).toBe(550);
  });
});

import { afterAll, beforeAll, vi } from "vitest";

const e2ePrices = vi.hoisted(() => ({
  RELIANCE: 1200,
}));

vi.mock("@/server/market-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/market-data")>();
  return {
    ...actual,
    getQuotes: vi.fn(async (rawSymbols?: string[]) => {
      const syms =
        Array.isArray(rawSymbols) && rawSymbols.length
          ? rawSymbols
          : Object.keys(e2ePrices);
      const quotes = syms.map((s) => {
        const inst = actual.resolveInstrument(s);
        const key = String(inst.symbol || s).toUpperCase();
        const ltp = e2ePrices[key as keyof typeof e2ePrices] ?? 1200;
        return {
          symbol: key,
          name: inst.name,
          exchange: inst.exchange,
          lot: inst.lot,
          ltp,
          open: ltp,
          high: ltp,
          low: ltp,
          prevClose: ltp,
          change: 0,
          changePct: 0,
          source: "test-mock",
          timestamp: new Date().toISOString(),
        };
      });
      return { quotes, fetchedAt: new Date().toISOString() };
    }),
  };
});

async function apiCall(
  method: string,
  path: string,
  { body, token }: { body?: unknown; token?: string } = {},
) {
  const { handleApi } = await import("@/server/api-handler");
  const cleanPath = path.startsWith("/") ? path.slice(1) : path;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers["authorization"] = `Bearer ${token}`;
  const req = new Request(`http://localhost:3000/api/${cleanPath}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const res = await handleApi(req, cleanPath.split("?")[0] || "");
  const text = await res.text();
  return {
    status: res.status,
    data: text ? JSON.parse(text) : null,
  };
}

describe("Classic Challenge points E2E", () => {
  const origAdminEmail = process.env["ADMIN_EMAIL"];
  const origAdminPw = process.env["ADMIN_PASSWORD"];
  let adminToken = "";

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-16T06:00:00Z"));
    process.env["ADMIN_EMAIL"] = "admin@indifunded.com";
    process.env["ADMIN_PASSWORD"] = "TestAdminPass!2026";
    const admRes = await apiCall("POST", "/auth/admin-login", {
      body: { email: "admin@indifunded.com", password: "TestAdminPass!2026" },
    });
    expect(admRes.status).toBe(200);
    adminToken = String(admRes.data.token || "");
  });

  afterAll(() => {
    vi.useRealTimers();
    if (origAdminEmail === undefined) delete process.env["ADMIN_EMAIL"];
    else process.env["ADMIN_EMAIL"] = origAdminEmail;
    if (origAdminPw === undefined) delete process.env["ADMIN_PASSWORD"];
    else process.env["ADMIN_PASSWORD"] = origAdminPw;
  });

  it("assigns 550 pt target for Starter, counts Buy 1200 -> Sell 1250 as +50 pts, and auto-passes at 550 pts", async () => {
    const email = `classic_pts_${Math.random().toString(36).slice(2, 7)}@example.com`;
    await apiCall("POST", "/auth/signup", {
      body: {
        name: "Points Trader",
        email,
        password: "Password@123",
        phone: "9876543210",
      },
    });
    const login = await apiCall("POST", "/auth/local-login", {
      body: { email, password: "Password@123" },
    });
    const traderToken = String(login.data.token || "");

    const order = await apiCall("POST", "/orders/upi", {
      body: {
        customer_name: "Points Trader",
        customer_email: email,
        customer_phone: "9876543210",
        utr: `UTR${Math.floor(100000000 + Math.random() * 900000000)}`,
        plan_id: "plan-starter",
      },
    });
    expect(order.status).toBe(200);
    expect(order.data.product_config_snapshot?.profit_target_points).toBe(550);

    const complete = await apiCall("PATCH", `/orders/${order.data.id}/status`, {
      token: adminToken,
      body: { status: "completed" },
    });
    expect(complete.status).toBe(200);

    const initial = await apiCall("GET", "/me/accounts", {
      token: traderToken,
    });
    const acct = initial.data.accounts[0];
    expect(acct.profit_target_points).toBe(550);
    expect(acct.is_classic_points_mode).toBe(true);
    expect(acct.points_earned).toBe(0);
    expect(acct.points_remaining).toBe(550);

    // Buy 10 qty @ 1200, Sell 10 qty @ 1250 => +50 pts (NOT +500!)
    e2ePrices.RELIANCE = 1200;
    expect(
      (
        await apiCall("POST", "/me/orders", {
          token: traderToken,
          body: {
            account_id: acct.id,
            symbol: "RELIANCE",
            side: "BUY",
            qty: 10,
            type: "MARKET",
          },
        })
      ).status,
    ).toBe(200);
    e2ePrices.RELIANCE = 1250;
    expect(
      (
        await apiCall("POST", "/me/orders", {
          token: traderToken,
          body: {
            account_id: acct.id,
            symbol: "RELIANCE",
            side: "SELL",
            qty: 10,
            type: "MARKET",
          },
        })
      ).status,
    ).toBe(200);

    const afterTrade1 = await apiCall("GET", "/me/dashboard", {
      token: traderToken,
    });
    const dashAcct = afterTrade1.data.accounts.find(
      (a: { id: string }) => a.id === acct.id,
    );
    expect(dashAcct.points_earned).toBe(50);
    expect(dashAcct.points_remaining).toBe(500);
    expect(dashAcct.status).toBe("Active");

    // Buy 1 qty @ 1000, Sell 1 qty @ 1500 => +500 pts (total 550 pts -> auto-pass!)
    e2ePrices.RELIANCE = 1000;
    expect(
      (
        await apiCall("POST", "/me/orders", {
          token: traderToken,
          body: {
            account_id: acct.id,
            symbol: "RELIANCE",
            side: "BUY",
            qty: 1,
            type: "MARKET",
          },
        })
      ).status,
    ).toBe(200);
    e2ePrices.RELIANCE = 1500;
    expect(
      (
        await apiCall("POST", "/me/orders", {
          token: traderToken,
          body: {
            account_id: acct.id,
            symbol: "RELIANCE",
            side: "SELL",
            qty: 1,
            type: "MARKET",
          },
        })
      ).status,
    ).toBe(200);

    const afterPass = await apiCall("GET", "/me/accounts", {
      token: traderToken,
    });
    const passed = afterPass.data.accounts.find(
      (a: { id: string }) => a.id === acct.id,
    );
    expect(passed.status).toBe("Passed");
    expect(passed.points_earned).toBe(550);
    expect(passed.points_remaining).toBe(0);
    expect(passed.points_progress_pct).toBe(100);
    expect(passed.points_target_reached).toBe(true);
  });
});
