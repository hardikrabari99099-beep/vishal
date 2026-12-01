import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { isBootstrappedAdminEmail } from "../lib/firebase-schema";
import { handleApi } from "../server/api-handler";

const mocks = vi.hoisted(() => ({
  loginWithGoogleMock: vi.fn(async () => ({ role: "admin" })),
  isFirebaseAdminMock: vi.fn(() => false),
  fetchCloudSummaryMock: vi.fn(async () => ({
    connected: false,
    email: "",
    totalRecords: 0,
    counts: {},
  })),
  syncCollectionsMock: vi.fn(async () => ({ syncedCount: 0 })),
  fetchCloudSnapshotMock: vi.fn(async () => ({
    collections: {},
    siteConfig: {},
    totalRecords: 0,
  })),
}));

vi.mock("@/lib/router-compat", () => ({
  Link: ({
    to,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "adm-rubi", email: "rubifunded@gmail.com", role: "admin" },
    loading: false,
    loginWithGoogle: mocks.loginWithGoogleMock,
  }),
}));

vi.mock("@/context/SettingsContext", () => ({
  broadcastSync: vi.fn(),
}));

vi.mock("@/lib/firebase", async (importOriginal) => {
  const mod = (await importOriginal()) as Record<string, unknown>;
  return {
    ...mod,
    isFirebaseAdminUser: mocks.isFirebaseAdminMock,
    fetchCloudDatabaseSummary: mocks.fetchCloudSummaryMock,
    syncCollectionsToFirestore: mocks.syncCollectionsMock,
    fetchCloudDatabaseSnapshot: mocks.fetchCloudSnapshotMock,
  };
});

describe("Admin Panel Recovery & Owner Admin Bootstrapping", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("authorizes rubifunded@gmail.com in firebase-schema and verified firestore.rules", () => {
    expect(isBootstrappedAdminEmail("rubifunded@gmail.com")).toBe(true);
    expect(isBootstrappedAdminEmail("  RUBIFUNDED@GMAIL.COM ")).toBe(true);
    expect(isBootstrappedAdminEmail("trader@example.com")).toBe(false);

    const rulesText = readFileSync(
      resolve(process.cwd(), "firestore.rules"),
      "utf8",
    );
    expect(rulesText).toMatch(
      /function isBootstrappedAdmin\(\)[\s\S]*isVerified\(\) && request\.auth\.token\.email == 'rubifunded@gmail\.com'/,
    );
  });

  it("elevates verified rubifunded@gmail.com via /auth/firebase-login and returns expanded /admin/stats", async () => {
    vi.stubGlobal("fetch", async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("identitytoolkit.googleapis.com/v1/accounts:lookup")) {
        return new Response(
          JSON.stringify({
            users: [
              {
                localId: "fb-rubi-1",
                email: "rubifunded@gmail.com",
                emailVerified: true,
                displayName: "Rubi Admin",
              },
            ],
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
      return new Response(null, { status: 404 });
    });

    const loginRes = await handleApi(
      new Request("http://localhost:3000/api/auth/firebase-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: "valid-rubi-firebase-token" }),
      }),
      "auth/firebase-login",
    );
    expect(loginRes.status).toBe(200);
    const loginJson = await loginRes.json();
    expect(loginJson.user?.role).toBe("admin");
    expect(loginJson.user?.email).toBe("rubifunded@gmail.com");
    expect(String(loginJson.token || "").startsWith("ifa.")).toBe(true);

    const statsRes = await handleApi(
      new Request("http://localhost:3000/api/admin/stats", {
        method: "GET",
        headers: { Authorization: `Bearer ${loginJson.token}` },
      }),
      "admin/stats",
    );
    expect(statsRes.status).toBe(200);
    const statsJson = await statsRes.json();
    expect(typeof statsJson.plans).toBe("number");
    expect(typeof statsJson.blogs).toBe("number");
    expect(typeof statsJson.users).toBe("number");
    expect(typeof statsJson.accounts).toBe("number");
    expect(typeof statsJson.funded_accounts).toBe("number");
    expect(typeof statsJson.active_accounts).toBe("number");
    expect(typeof statsJson.certificates).toBe("number");
    expect(typeof statsJson.coupons).toBe("number");
    expect(typeof statsJson.tickets).toBe("number");
    expect(statsJson.storage_mode).toBe("memory");
    expect(statsJson.db_persistent).toBe(false);
  });

  it("shows explicit error banner with Retry when /admin/stats fails and renders expanded KPIs on recovery", async () => {
    const { api } = await import("@/lib/api");
    let attempt = 0;
    const getSpy = vi
      .spyOn(api, "get")
      .mockImplementation(async (url: string) => {
        if (url === "/admin/stats") {
          attempt += 1;
          if (attempt === 1) {
            throw {
              response: { data: { detail: "Admin session expired" } },
              message: "Request failed with status code 401",
            };
          }
          return {
            data: {
              plans: 5,
              blogs: 3,
              leads: 0,
              orders: 0,
              pending_orders: 0,
              revenue: 0,
              payout_requests: 0,
              pending_payouts: 0,
              users: 2,
              accounts: 2,
              funded_accounts: 1,
              active_accounts: 2,
              certificates: 1,
              coupons: 3,
              active_coupons: 3,
              tickets: 0,
              open_tickets: 0,
              storage_mode: "memory",
              db_persistent: false,
            },
          };
        }
        return { data: {} };
      });

    const { AdminDashboard } = await import("@/views/admin/AdminPages");
    render(<AdminDashboard />);

    const errorBanner = await screen.findByTestId("admin-stats-error");
    expect(errorBanner).toHaveTextContent("Unable to load Admin data");
    expect(errorBanner).toHaveTextContent("Admin session expired");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => {
      expect(screen.queryByTestId("admin-stats-error")).not.toBeInTheDocument();
    });

    expect(screen.getByTestId("admin-storage-notice")).toHaveTextContent(
      "Preview / Local Storage Mode",
    );
    expect(screen.getByTestId("stat-plans")).toHaveTextContent("5");
    expect(screen.getByTestId("stat-blogs")).toHaveTextContent("3");
    expect(screen.getByTestId("stat-users")).toHaveTextContent("2");
    expect(screen.getByTestId("stat-accounts")).toHaveTextContent("2");
    expect(screen.getByTestId("stat-accounts")).toHaveTextContent(
      "1 funded · 2 active",
    );
    expect(screen.getByTestId("stat-certificates")).toHaveTextContent("1");
    expect(screen.getByTestId("stat-coupons")).toHaveTextContent("3");
    expect(screen.getByTestId("stat-payout_requests")).toHaveTextContent("0");
    expect(screen.getByTestId("stat-tickets")).toHaveTextContent("0");

    getSpy.mockRestore();
  });

  it("handles null or malformed collection records gracefully in /admin/stats and auto-retries transient 500 errors", async () => {
    const rt = (globalThis as Record<string, unknown>)[
      "__indifundedRuntimeStore"
    ] as { memoryCollections?: Map<string, Map<string, unknown>> } | undefined;
    rt?.memoryCollections?.set(
      "orders",
      new Map<string, unknown>([
        ["bad-null", null],
        ["ok-order", { id: "ok-order", status: "completed", amount: 2499 }],
      ]),
    );
    rt?.memoryCollections?.set(
      "support_tickets",
      new Map<string, unknown>([["bad-ticket", null]]),
    );

    vi.stubGlobal("fetch", async (url: string | URL | Request) => {
      if (
        String(url).includes(
          "identitytoolkit.googleapis.com/v1/accounts:lookup",
        )
      ) {
        return new Response(
          JSON.stringify({
            users: [
              {
                localId: "fb-rubi-2",
                email: "rubifunded@gmail.com",
                emailVerified: true,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(null, { status: 404 });
    });

    const loginRes = await handleApi(
      new Request("http://localhost:3000/api/auth/firebase-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: "valid-rubi-firebase-token" }),
      }),
      "auth/firebase-login",
    );
    const { token } = await loginRes.json();

    const statsRes = await handleApi(
      new Request("http://localhost:3000/api/admin/stats", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      }),
      "admin/stats",
    );
    expect(statsRes.status).toBe(200);
    const statsJson = await statsRes.json();
    expect(statsJson.orders).toBe(1);
    expect(statsJson.revenue).toBe(2499);

    rt?.memoryCollections?.set("orders", new Map());
    rt?.memoryCollections?.set("support_tickets", new Map());

    const { api } = await import("@/lib/api");
    let calls = 0;
    const getSpy = vi
      .spyOn(api, "get")
      .mockImplementation(async (url: string) => {
        if (url === "/admin/stats") {
          calls += 1;
          if (calls === 1) {
            throw {
              response: {
                status: 500,
                data: { detail: "Internal server error" },
              },
              message: "Request failed with status code 500",
            };
          }
          return {
            data: {
              plans: 5,
              blogs: 3,
              leads: 0,
              orders: 0,
              pending_orders: 0,
              revenue: 0,
              payout_requests: 0,
              pending_payouts: 0,
              users: 2,
              accounts: 2,
              funded_accounts: 1,
              active_accounts: 2,
              certificates: 1,
              coupons: 3,
              active_coupons: 3,
              tickets: 0,
              open_tickets: 0,
              storage_mode: "memory",
              db_persistent: false,
            },
          };
        }
        return { data: {} };
      });

    const { AdminDashboard } = await import("@/views/admin/AdminPages");
    render(<AdminDashboard />);

    await waitFor(() => {
      expect(screen.getByTestId("stat-plans")).toHaveTextContent("5");
    });
    expect(calls).toBe(2);
    expect(screen.queryByTestId("admin-stats-error")).not.toBeInTheDocument();

    getSpy.mockRestore();
  });
});
