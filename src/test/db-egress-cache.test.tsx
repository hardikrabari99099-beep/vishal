import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { render } from "@testing-library/react";
import {
  clearServerDbCache,
  handleApi,
  withDbReadCache,
} from "@/server/api-handler";
import { evaluateAccountsBatch } from "@/server/risk-engine";
import { SettingsProvider } from "@/context/SettingsContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { AuthProvider } from "@/context/AuthContext";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";
import { DEFAULT_PLANS } from "@/lib/default-plans";
import { api } from "@/lib/api";

vi.mock("@/lib/router-compat", () => ({
  Link: ({
    to,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    to?: string;
    children?: React.ReactNode;
  }) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/", search: "" }),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  useParams: () => ({}),
}));

describe("Database egress & caching optimizations", () => {
  beforeEach(() => {
    clearServerDbCache();
  });

  afterEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("coalesces concurrent DB reads in withDbReadCache and invalidates cleanly on writes", async () => {
    const docs = {
      plans: [
        { id: "p1", name: "Starter 50K", active: true },
        { id: "p2", name: "Pro 100K", active: true },
      ],
    } as Record<string, Array<Record<string, unknown>>>;

    let allCalls = 0;
    let getCalls = 0;
    let fieldCalls = 0;

    const rawStore = {
      async all(col: string) {
        allCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return [...(docs[col] || [])];
      },
      async get(col: string, id: string) {
        getCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return (docs[col] || []).find((d) => d.id === id) || null;
      },
      async findByField(col: string, field: string, value: unknown) {
        fieldCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return (docs[col] || []).filter((d) => d[field] === value);
      },
      async put(col: string, doc: Record<string, unknown>) {
        docs[col] = [...(docs[col] || []).filter((d) => d.id !== doc.id), doc];
        return doc;
      },
      async del(col: string, id: string) {
        docs[col] = (docs[col] || []).filter((d) => d.id !== id);
        return true;
      },
      async delAll(col: string) {
        docs[col] = [];
        return true;
      },
    };

    const cached = withDbReadCache(rawStore, "test-egress");

    // 5 concurrent callers share 1 underlying DB query (single-flight)
    const concurrent = await Promise.all([
      cached.all("plans"),
      cached.all("plans"),
      cached.all("plans"),
      cached.all("plans"),
      cached.all("plans"),
    ]);
    expect(allCalls).toBe(1);
    expect(concurrent[0]).toHaveLength(2);

    // Subsequent sequential reads hit cache without touching DB
    await cached.all("plans");
    await cached.all("plans");
    expect(allCalls).toBe(1);

    // all("plans") already warmed individual doc cache for p1/p2 -> 0 extra DB calls
    const cachedP1 = await cached.get("plans", "p1");
    expect(cachedP1?.name).toBe("Starter 50K");
    expect(getCalls).toBe(0);

    // Uncached single-doc get coalesces concurrent callers into 1 DB call
    docs.users = [{ id: "u1", name: "Trader One" }];
    await Promise.all([cached.get("users", "u1"), cached.get("users", "u1")]);
    expect(getCalls).toBe(1);
    await cached.get("users", "u1");
    expect(getCalls).toBe(1);

    // findByField on cached "plans" filters in-memory from cache.all -> 0 DB calls
    const cachedActivePlans = await cached.findByField("plans", "active", true);
    expect(cachedActivePlans).toHaveLength(2);
    expect(fieldCalls).toBe(0);

    // Concurrent findByField on an uncached collection coalesces into 1 DB call
    docs.orders = [{ id: "o1", user_id: "u1" }];
    await Promise.all([
      cached.findByField("orders", "user_id", "u1"),
      cached.findByField("orders", "user_id", "u1"),
    ]);
    expect(fieldCalls).toBe(1);
    await cached.findByField("orders", "user_id", "u1");
    expect(fieldCalls).toBe(1);

    // Write invalidates all/field caches and updates doc cache via write-through (0 extra get calls)
    await cached.put("plans", {
      id: "p1",
      name: "Starter 50K v2",
      active: true,
    });
    const updated = await cached.get("plans", "p1");
    expect(updated?.name).toBe("Starter 50K v2");
    expect(getCalls).toBe(1);

    const updatedAll = await cached.all("plans");
    expect(updatedAll.find((p) => p.id === "p1")?.name).toBe("Starter 50K v2");
    expect(allCalls).toBe(2);

    await cached.del("plans", "p2");
    const afterDel = await cached.all("plans");
    expect(afterDel).toHaveLength(1);

    await cached.delAll("plans");
    const afterDelAll = await cached.all("plans");
    expect(afterDelAll).toHaveLength(0);
  });

  it("serves public GET endpoints with ETag + Cache-Control + 304 Not Modified while keeping sensitive routes no-store", async () => {
    const req1 = new Request("http://localhost:3000/api/plans", {
      method: "GET",
    });
    const res1 = await handleApi(req1, "plans");
    expect(res1.status).toBe(200);
    const cc = res1.headers.get("cache-control") || "";
    const etag = res1.headers.get("etag") || "";
    expect(cc).toContain("public");
    expect(cc).toContain("max-age=");
    expect(etag).toMatch(/^W\/"v\d+-[A-Za-z0-9_-]+"$/);

    // Conditional request with matching ETag returns 304 with empty body
    const req304 = new Request("http://localhost:3000/api/plans", {
      method: "GET",
      headers: { "If-None-Match": etag },
    });
    const res304 = await handleApi(req304, "plans");
    expect(res304.status).toBe(304);
    expect(await res304.text()).toBe("");

    // Explicit cache-bypass query returns no-store 200
    const reqRefresh = new Request(
      "http://localhost:3000/api/plans?_refresh=1",
      {
        method: "GET",
      },
    );
    const resRefresh = await handleApi(reqRefresh, "plans");
    expect(resRefresh.status).toBe(200);
    expect(resRefresh.headers.get("cache-control")).toContain("no-store");

    // Sync version & candles remain strictly no-store
    const syncRes = await handleApi(
      new Request("http://localhost:3000/api/sync/version"),
      "sync/version",
    );
    expect(syncRes.headers.get("cache-control")).toContain("no-store");
  });

  it("evaluateAccountsBatch skips redundant db.put writes when account metrics have not changed and scopes reads by user_id", async () => {
    const acct = {
      id: "acct-1",
      user_id: "u-1",
      user_email: "trader@example.com",
      account_number: "IF-1001",
      product_type: "classic",
      plan_name: "50K",
      status: "Active",
      account_type: "Challenge",
      starting_capital: 50000,
      balance: 50000,
      current_equity: 50000,
      realized_pnl: 0,
      open_pnl: 0,
      daily_loss_pct: 5,
      max_drawdown_pct: 10,
      profit_target_pct: 10,
      min_trading_days: 3,
      trading_enabled: true,
    };

    let putCount = 0;
    let allCount = 0;
    let findByFieldCount = 0;
    let storedAccount = { ...acct };

    const mockDb = {
      async all() {
        allCount += 1;
        return [];
      },
      async findByField() {
        findByFieldCount += 1;
        return [];
      },
      async get(col: string, id: string) {
        if (col === "settings" && id === "site") return null;
        return null;
      },
      async put(col: string, doc: Record<string, unknown>) {
        putCount += 1;
        if (col === "trader_accounts") storedAccount = doc as typeof acct;
        return doc;
      },
    };

    // First evaluation initializes computed risk fields and writes once
    const first = await evaluateAccountsBatch({
      db: mockDb,
      accounts: [storedAccount],
      quoteMap: {},
      nowIso: "2026-11-30T08:00:00.000Z",
    });
    expect(first.persisted).toBe(1);
    expect(putCount).toBe(1);
    expect(allCount).toBe(0);
    expect(findByFieldCount).toBe(3);

    // Second evaluation with identical state skips db.put completely
    const second = await evaluateAccountsBatch({
      db: mockDb,
      accounts: [storedAccount],
      quoteMap: {},
      nowIso: "2026-11-30T08:00:06.000Z",
    });
    expect(second.persisted).toBe(0);
    expect(putCount).toBe(1);
  });

  it("skips redundant mount API fetches when SSR initial props are provided", async () => {
    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValue({ data: [] } as never);
    const { MonthlyLeaderboard } = await import("@/components/HomeSections");
    const { default: WeeklyHighestPayout } =
      await import("@/components/WeeklyHighestPayout");

    const { unmount } = render(
      <ThemeProvider>
        <SettingsProvider initialSettings={DEFAULT_SETTINGS}>
          <AuthProvider>
            <MonthlyLeaderboard
              initialRows={[
                {
                  id: "lb-1",
                  name: "Arjun",
                  trader_id: "IF-801",
                  total_payout: 185000,
                  profit_pct: 14.2,
                },
              ]}
            />
            <WeeklyHighestPayout
              initialRows={[
                {
                  trader_name: "Priya",
                  plan: "100K",
                  account_size: 100000,
                  amount: 72000,
                  payout_date: "2026-11-28",
                },
              ]}
            />
          </AuthProvider>
        </SettingsProvider>
      </ThemeProvider>,
    );

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    const calledUrls = getSpy.mock.calls.map((c) => String(c[0]));
    expect(calledUrls).not.toContain("/settings");
    expect(calledUrls).not.toContain("/leaderboard");
    expect(calledUrls).not.toContain("/weekly-highest-payouts");
    expect(DEFAULT_PLANS.length).toBeGreaterThan(0);

    unmount();
  });
});
