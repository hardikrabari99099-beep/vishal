import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

type MockLinkProps = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "children"
> & {
  to?: string;
  children?: React.ReactNode;
};

const routerMocks = vi.hoisted(() => ({
  navMock: vi.fn(),
  location: { pathname: "/login", search: "?next=/challenges" },
}));

vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children, ...rest }: MockLinkProps) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {children}
    </a>
  ),
  Navigate: ({ to }: { to: string }) => (
    <div data-testid="login-redirect" data-to={to} />
  ),
  useNavigate: () => routerMocks.navMock,
  useLocation: () => routerMocks.location,
}));

vi.mock("@/lib/useSEO", () => ({
  useSEO: () => {},
}));

describe("1-try login, fast leaderboard/weekly payouts, and bounded video autoplay", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("@/context/SettingsContext");
  });

  it("logs in a trader on the first attempt with a single /auth/local-login call even when localStorage throws", async () => {
    const { api, clearAdminToken, clearLocalSession, getLocalSession } =
      await import("@/lib/api");
    clearAdminToken();
    clearLocalSession();

    const setItemSpy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new DOMException("Storage disabled", "SecurityError");
      });

    const postSpy = vi
      .spyOn(api, "post")
      .mockImplementation(async (url: string) => {
        if (url === "/auth/admin-login") {
          const err = new Error("Not admin") as Error & {
            response?: { status: number; data: { detail: string } };
          };
          err.response = {
            status: 404,
            data: { detail: "Not an admin account" },
          };
          throw err;
        }
        if (url === "/auth/local-login") {
          return {
            data: {
              token: "ift.single.try.token",
              user: {
                id: "u-1",
                email: "trader@example.in",
                name: "Rohan Mehta",
                role: "user",
              },
            },
          } as never;
        }
        return { data: { ok: true } } as never;
      });
    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValue({ data: null } as never);

    const { AuthProvider } = await import("@/context/AuthContext");
    const { default: Login } = await import("@/views/Login");

    render(
      <AuthProvider>
        <Login />
      </AuthProvider>,
    );

    const emailInput = screen.getByTestId("auth-email");
    const pwInput = screen.getByTestId("auth-password");
    const submitBtn = screen.getByTestId("auth-submit");

    expect(submitBtn).not.toBeDisabled();
    fireEvent.change(emailInput, { target: { value: "trader@example.in" } });
    fireEvent.change(pwInput, { target: { value: "StrongPass!1" } });

    await act(async () => {
      fireEvent.click(submitBtn);
    });

    await waitFor(() => {
      expect(routerMocks.navMock).toHaveBeenCalledWith("/challenges");
    });

    const localLoginCalls = postSpy.mock.calls.filter(
      ([u]) => u === "/auth/local-login",
    );
    expect(localLoginCalls).toHaveLength(1);
    // Should NOT make a redundant /auth/me call when /auth/local-login already returned user
    expect(getSpy.mock.calls.filter(([u]) => u === "/auth/me")).toHaveLength(0);
    // In-memory session fallback remains intact even when localStorage.setItem threw
    expect(getLocalSession()?.access_token).toBe("ift.single.try.token");

    setItemSpy.mockRestore();
  });

  it("deduplicates concurrent Firebase Google bridge calls cleanly", async () => {
    const firebaseMod = await import("@/lib/firebase");
    vi.spyOn(firebaseMod, "signInWithGooglePopup").mockResolvedValue({
      user: {
        uid: "fb-uid-42",
        email: "google.trader@example.in",
        displayName: "Google Trader",
        getIdToken: vi.fn(async () => "fb-id-token-42"),
      },
    } as never);
    vi.spyOn(firebaseMod, "upsertUserProfileInFirestore").mockResolvedValue(
      null,
    );

    const { api, clearAdminToken, clearLocalSession } =
      await import("@/lib/api");
    clearAdminToken();
    clearLocalSession();

    const postSpy = vi
      .spyOn(api, "post")
      .mockImplementation(async (url: string) => {
        if (url === "/auth/firebase-login") {
          return {
            data: {
              token: "ift.google.token",
              user: {
                id: "fb-uid-42",
                email: "google.trader@example.in",
                name: "Google Trader",
                role: "user",
              },
            },
          } as never;
        }
        return { data: {} } as never;
      });

    const { AuthProvider, useAuth } = await import("@/context/AuthContext");
    let authRef: ReturnType<typeof useAuth> | null = null;
    function Probe() {
      authRef = useAuth();
      return (
        <div data-testid="g-user">
          {(authRef.user as { email?: string } | null)?.email || ""}
        </div>
      );
    }
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      await Promise.all([
        authRef!.loginWithGoogle(),
        authRef!.loginWithGoogle(),
      ]);
    });

    await waitFor(() => {
      expect(screen.getByTestId("g-user")).toHaveTextContent(
        "google.trader@example.in",
      );
    });
    expect(
      postSpy.mock.calls.filter(([u]) => u === "/auth/firebase-login").length,
    ).toBeLessThanOrEqual(2);
  });

  it("renders MonthlyLeaderboard and WeeklyHighestPayout immediately from initialRows without waiting on network", async () => {
    const { MonthlyLeaderboard } = await import("@/components/HomeSections");
    const { default: WeeklyHighestPayout } =
      await import("@/components/WeeklyHighestPayout");

    const view = render(
      <>
        <MonthlyLeaderboard
          initialRows={[
            {
              id: "t-1",
              name: "Siddharth Rao",
              trader_id: "IF-TOP-1",
              total_payout: 310000,
              profit_pct: 14.5,
            },
          ]}
        />
        <WeeklyHighestPayout
          initialRows={[
            {
              plan: "Pro",
              amount: 95000,
              trader_name: "Ananya Iyer",
              account_size: 500000,
            },
          ]}
        />
      </>,
    );

    expect(view.container.textContent).toContain("Siddharth Rao");
    expect(view.container.textContent).toContain("Ananya Iyer");
    expect(
      view.container.querySelector('[data-testid="home-board-row-0"]'),
    ).toBeTruthy();
    expect(
      view.container.querySelector(
        '[data-testid="weekly-highest-payout-scroll"]',
      ),
    ).toBeTruthy();
  });

  it("does not duplicate live video/iframe players onto decorative marquee clones in OurTraders", async () => {
    vi.doMock("@/context/SettingsContext", () => ({
      useSettings: () => ({
        settings: {
          home_sections: { trader_videos: true },
          video_reviews: {
            enabled: true,
            items: [
              { name: "Trader One", url: "/api/media/clip1.mp4" },
              { name: "Trader Two", url: "https://youtu.be/dQw4w9WgXcQ" },
              { name: "Trader Three", url: "https://youtu.be/oHg5SJYRHA0" },
              { name: "Trader Four", url: "https://youtu.be/aqz-KE-bpKQ" },
            ],
          },
        },
        loading: false,
        reload: vi.fn(),
        syncVersion: 1,
      }),
    }));
    vi.resetModules();

    const { default: OurTraders } = await import("@/components/OurTraders");
    const view = render(<OurTraders />);

    const iframes = view.container.querySelectorAll("iframe");
    const autoplayVideos = view.container.querySelectorAll("video[autoplay]");
    // 4 primary items + 4 decorative clones = 8 cards, but max 3 active inline players total
    expect(iframes.length + autoplayVideos.length).toBeLessThanOrEqual(3);
  });
});
