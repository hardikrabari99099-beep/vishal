import { describe, expect, it } from "vitest";
import {
  MAX_CLASSIC_POINTS_TRADES_PER_DAY,
  PRODUCT_TYPES,
  computeAccountPointsStats,
  computeAccountRiskSnapshot,
  computeTradePoints,
  countTradesUsedOnDay,
  formatPoints,
  resolveAccountMaxTradesPerDay,
  resolveClassicTargetPoints,
} from "@/lib/funding-products";

describe("Classic Challenge point-target calculation", () => {
  it("computes raw price points independent of lot size, qty, or rupee P&L", () => {
    // Exact user example: buy 25,240 -> sell 25,250 = +10 pts regardless of qty or pnl
    expect(
      computeTradePoints({
        side: "BUY",
        entry: 25240,
        exit: 25250,
        qty: 1,
        pnl: 10,
      }),
    ).toBe(10);
    expect(
      computeTradePoints({
        side: "BUY",
        entry: 25240,
        exit: 25250,
        qty: 75,
        pnl: 750,
      }),
    ).toBe(10);
    expect(
      computeTradePoints({
        side: "BUY",
        entry: 25240,
        exit: 25250,
        qty: 500,
        pnl: 50000,
      }),
    ).toBe(10);
    expect(
      computeTradePoints({
        side: "BUY",
        entry: 1200,
        exit: 1180,
        qty: 50,
        pnl: -1000,
      }),
    ).toBe(-20);
    expect(
      computeTradePoints({ side: "SELL", entry: 25250, exit: 25240, qty: 25 }),
    ).toBe(10);
    expect(
      computeTradePoints({ side: "SELL", entry: 1200, exit: 1230.25, qty: 10 }),
    ).toBe(-30.25);
    // Missing/zero entry or exit never falls back to pnl / 100
    expect(
      computeTradePoints({ side: "BUY", entry: 0, exit: 1250, pnl: 5000 }),
    ).toBe(0);
    expect(computeTradePoints({ side: "BUY", pnl: 5000 })).toBe(0);
  });

  it("caps Classic Points Challenge at 3 round-trip trades per IST day", () => {
    expect(MAX_CLASSIC_POINTS_TRADES_PER_DAY).toBe(3);
    expect(
      resolveAccountMaxTradesPerDay(
        {
          product_type: PRODUCT_TYPES.CLASSIC,
          account_type: "Challenge",
          plan_id: "plan-master",
          trades_per_day: 5,
        },
        { trades_per_day: 5 },
      ),
    ).toBe(3);
    expect(
      resolveAccountMaxTradesPerDay({
        product_type: PRODUCT_TYPES.CLASSIC,
        account_type: "Challenge",
        plan_id: "plan-starter",
        trades_per_day: 2,
      }),
    ).toBe(2);
    const usage = countTradesUsedOnDay({
      dayKey: "2026-11-16",
      trades: [
        { out: "2026-11-16T04:00:00Z" },
        { out: "2026-11-15T18:00:00Z" }, // 2026-11-15 23:30 IST (previous day)
      ],
      positions: [
        { qty: 10, created_at: "2026-11-16T05:00:00Z" },
        { qty: 0, created_at: "2026-11-16T04:00:00Z" },
      ],
      orders: [
        { status: "Pending", created_at: "2026-11-16T06:00:00Z" },
        { status: "Executed", created_at: "2026-11-16T04:00:00Z" },
      ],
    });
    expect(usage.closedToday).toBe(1);
    expect(usage.openToday).toBe(1);
    expect(usage.pendingEntriesToday).toBe(1);
    expect(usage.totalUsed).toBe(3);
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
      { side: "BUY", entry: 1200, exit: 1250, qty: 10, pnl: 500 }, // +50 raw pts
      { side: "SELL", entry: 1500, exit: 1400, qty: 5, pnl: 500 }, // +100 raw pts
      { side: "BUY", entry: 900, exit: 880, qty: 10, pnl: -200 }, // -20 raw pts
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
        { side: "BUY", entry: 1000, exit: 1300, qty: 1, pnl: 300 }, // +300 raw pts
        { side: "SELL", entry: 2000, exit: 1750, qty: 5, pnl: 1250 }, // +250 raw pts
      ],
    });
    expect(passedSnap.is_classic_points_mode).toBe(true);
    expect(passedSnap.points_earned).toBe(550);
    expect(passedSnap.points_remaining).toBe(0);
    expect(passedSnap.points_progress_pct).toBe(100);
    expect(passedSnap.points_target_reached).toBe(true);
    expect(passedSnap.max_trades_per_day).toBe(3);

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

  it("assigns 650 pt target for Standard (₹2L), counts raw price points independent of qty, enforces 3 trades/day IST, and promotes to ₹2L after passing", async () => {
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
        plan_id: "plan-standard",
      },
    });
    expect(order.status).toBe(200);
    expect(order.data.product_config_snapshot?.profit_target_points).toBe(650);

    const complete = await apiCall("PATCH", `/orders/${order.data.id}/status`, {
      token: adminToken,
      body: { status: "completed" },
    });
    expect(complete.status).toBe(200);

    const initial = await apiCall("GET", "/me/accounts", {
      token: traderToken,
    });
    const acct = initial.data.accounts[0];
    expect(acct.profit_target_points).toBe(650);
    expect(acct.is_classic_points_mode).toBe(true);
    expect(acct.trades_per_day).toBe(3);
    expect(acct.starting_capital).toBe(100000);
    expect(acct.plan_account_size).toBe(200000);
    expect(acct.points_earned).toBe(0);
    expect(acct.points_remaining).toBe(650);

    // Trade 1: Buy 16 qty @ 25240, Sell 16 qty @ 25250 => strictly +10 pts (NOT 1.6 pts)
    e2ePrices.RELIANCE = 25240;
    expect(
      (
        await apiCall("POST", "/me/orders", {
          token: traderToken,
          body: {
            account_id: acct.id,
            symbol: "RELIANCE",
            side: "BUY",
            qty: 16,
            type: "MARKET",
          },
        })
      ).status,
    ).toBe(200);
    e2ePrices.RELIANCE = 25250;
    expect(
      (
        await apiCall("POST", "/me/orders", {
          token: traderToken,
          body: {
            account_id: acct.id,
            symbol: "RELIANCE",
            side: "SELL",
            qty: 16,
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
    expect(dashAcct.points_earned).toBe(10);
    expect(dashAcct.points_remaining).toBe(640);
    expect(dashAcct.status).toBe("Active");

    // Trade 2: Buy 1 qty @ 1000, Sell 1 qty @ 1300 => +300 raw pts (total 310)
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
    e2ePrices.RELIANCE = 1300;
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

    // Trade 3: Buy 1 qty @ 1000, Sell 1 qty @ 1200 => +200 raw pts (total 510)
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
    e2ePrices.RELIANCE = 1200;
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

    // Trade 4 on the SAME IST day must be blocked (3/3 trades used)
    e2ePrices.RELIANCE = 1000;
    const blocked4 = await apiCall("POST", "/me/orders", {
      token: traderToken,
      body: {
        account_id: acct.id,
        symbol: "RELIANCE",
        side: "BUY",
        qty: 1,
        type: "MARKET",
      },
    });
    expect(blocked4.status).toBe(400);
    expect(String(blocked4.data?.detail || "")).toMatch(/3\/3 trades today/i);

    // Advance to the next IST trading day -> daily counter resets cleanly
    vi.setSystemTime(new Date("2026-11-17T06:00:00Z"));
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
    e2ePrices.RELIANCE = 1140;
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
    const funded = afterPass.data.accounts.find(
      (a: { parent_account_id?: string }) => a.parent_account_id === acct.id,
    );
    expect(passed.status).toBe("Passed");
    expect(passed.points_earned).toBe(650);
    expect(passed.points_remaining).toBe(0);
    expect(passed.points_progress_pct).toBe(100);
    expect(passed.points_target_reached).toBe(true);
    expect(funded).toBeTruthy();
    expect(funded.status).toBe("Funded");
    expect(funded.starting_capital).toBe(200000);
    expect(funded.balance).toBe(200000);
  });
});
