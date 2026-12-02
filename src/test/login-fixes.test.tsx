import React from "react";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import nodemailer from "nodemailer";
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
  location: { pathname: "/login", search: "" },
  searchParams: new URLSearchParams(),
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
  useSearchParams: () => [routerMocks.searchParams, vi.fn()],
}));

vi.mock("@/lib/useSEO", () => ({
  useSEO: () => {},
}));

vi.mock("@/context/SettingsContext", () => ({
  useSettings: () => ({
    settings: {},
    loading: false,
    reload: vi.fn(),
    syncVersion: 1,
  }),
}));

describe("Login, Google Sign-In, Admin Auth, and Password Reset Fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    routerMocks.location = { pathname: "/login", search: "" };
    routerMocks.searchParams = new URLSearchParams();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("surfaces real Firebase popup-blocked and unauthorized-domain errors instead of 'Something went wrong.'", async () => {
    const firebaseMod = await import("@/lib/firebase");
    const popupMock = vi
      .spyOn(firebaseMod, "signInWithGooglePopup")
      .mockRejectedValueOnce(new Error("Firebase: Error (auth/popup-blocked)."))
      .mockRejectedValueOnce(
        new Error("Firebase: Error (auth/unauthorized-domain)."),
      )
      .mockRejectedValueOnce(
        new Error("Firebase: Error (auth/popup-closed-by-user)."),
      );

    const { AuthProvider } = await import("@/context/AuthContext");
    const { default: Login } = await import("@/views/Login");

    render(
      <AuthProvider>
        <Login />
      </AuthProvider>,
    );

    const googleBtn = screen.getByTestId("auth-google");

    await act(async () => {
      fireEvent.click(googleBtn);
    });
    expect(screen.getByTestId("auth-error")).toHaveTextContent(
      /popup was blocked/i,
    );

    await act(async () => {
      fireEvent.click(googleBtn);
    });
    expect(screen.getByTestId("auth-error")).toHaveTextContent(
      /domain is not authorized/i,
    );

    await act(async () => {
      fireEvent.click(googleBtn);
    });
    expect(screen.queryByTestId("auth-error")).not.toBeInTheDocument();
    expect(popupMock).toHaveBeenCalledTimes(3);
  });

  it("skips /auth/admin-login for normal trader emails and authenticates custom admin emails cleanly via /auth/local-login", async () => {
    const {
      api,
      clearAdminToken,
      clearLocalSession,
      getAdminToken,
      getLocalSession,
    } = await import("@/lib/api");
    clearAdminToken();
    clearLocalSession();

    const postSpy = vi
      .spyOn(api, "post")
      .mockImplementation(async (url: string, body: unknown) => {
        const email =
          typeof body === "object" && body && "email" in body
            ? String((body as { email: string }).email)
            : "";
        if (url === "/auth/local-login" && email === "trader@example.in") {
          return {
            data: {
              token: "ift.trader.token",
              user: {
                id: "u-trader",
                email: "trader@example.in",
                name: "Aarav Patel",
                role: "user",
              },
            },
          } as never;
        }
        if (url === "/auth/local-login" && email === "boss@company.in") {
          return {
            data: {
              token: "ifa.custom.admin.token",
              user: {
                id: "admin-indifunded",
                email: "boss@company.in",
                name: "IndiFunded Admin",
                role: "admin",
              },
            },
          } as never;
        }
        throw new Error(`Unexpected POST ${url}`);
      });

    const { AuthProvider, useAuth } = await import("@/context/AuthContext");
    let authRef: ReturnType<typeof useAuth> | null = null;
    function Probe() {
      authRef = useAuth();
      const u = authRef.user as { email?: string; role?: string } | null;
      return (
        <div data-testid="probe-user">
          {u ? `${u.email}:${u.role}` : "none"}
        </div>
      );
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      await authRef!.login("trader@example.in", "Pass@1234");
    });

    expect(
      postSpy.mock.calls.filter(([u]) => u === "/auth/admin-login"),
    ).toHaveLength(0);
    expect(getLocalSession()?.access_token).toBe("ift.trader.token");
    expect(screen.getByTestId("probe-user")).toHaveTextContent(
      "trader@example.in:user",
    );

    await act(async () => {
      await authRef!.login("boss@company.in", "AdminPass@123");
    });

    expect(getAdminToken()).toBe("ifa.custom.admin.token");
    expect(getLocalSession()).toBeNull();
    expect(screen.getByTestId("probe-user")).toHaveTextContent(
      "boss@company.in:admin",
    );
  });

  it("prevents stale startup 401 /auth/me responses from clearing a fresh login session", async () => {
    const { api, setLocalSession, getLocalSession, clearAdminToken } =
      await import("@/lib/api");
    clearAdminToken();
    setLocalSession({
      access_token: "ift.stale.boot.token",
      user: { id: "old", email: "old@example.in", role: "user" },
    });

    let rejectBootMe: ((err: unknown) => void) | null = null;
    vi.spyOn(api, "get").mockImplementation((url: string) => {
      if (url === "/auth/me") {
        return new Promise((_, reject) => {
          rejectBootMe = reject;
        }) as never;
      }
      return Promise.resolve({ data: null } as never);
    });
    vi.spyOn(api, "post").mockImplementation(async (url: string) => {
      if (url === "/auth/local-login") {
        return {
          data: {
            token: "ift.fresh.login.token",
            user: {
              id: "u-fresh",
              email: "fresh@example.in",
              name: "Fresh User",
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
      const u = authRef.user as { email?: string } | null;
      return <div data-testid="race-user">{u?.email || "none"}</div>;
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(rejectBootMe).not.toBeNull();
    });

    await act(async () => {
      await authRef!.login("fresh@example.in", "StrongPass!1");
    });
    expect(screen.getByTestId("race-user")).toHaveTextContent(
      "fresh@example.in",
    );

    await act(async () => {
      const err = new Error("Expired token") as Error & {
        response?: { status: number };
      };
      err.response = { status: 401 };
      rejectBootMe?.(err);
      await Promise.resolve();
    });

    expect(screen.getByTestId("race-user")).toHaveTextContent(
      "fresh@example.in",
    );
    expect(getLocalSession()?.access_token).toBe("ift.fresh.login.token");
  });

  it("renders ResetPassword invalid state without token and resets password cleanly with a valid token", async () => {
    const { api, getLocalSession, clearLocalSession, clearAdminToken } =
      await import("@/lib/api");
    clearLocalSession();
    clearAdminToken();

    const { AuthProvider } = await import("@/context/AuthContext");
    const { ForgotPassword, ResetPassword } =
      await import("@/views/ExtraPages");

    // 1. ForgotPassword surfaces inline error when reset emails are unavailable
    vi.spyOn(api, "post").mockResolvedValueOnce({
      data: {
        ok: false,
        fallback: "none",
        error: "Password reset emails are not configured on this server yet.",
      },
    } as never);

    const fpView = render(
      <AuthProvider>
        <ForgotPassword />
      </AuthProvider>,
    );
    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "trader@example.in" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Send reset link/i }));
    });
    expect(screen.getByTestId("forgot-error")).toHaveTextContent(
      /not configured/i,
    );
    fpView.unmount();

    // 2. ResetPassword without token shows invalid link message
    routerMocks.location = { pathname: "/reset-password", search: "" };
    const missingView = render(
      <AuthProvider>
        <ResetPassword />
      </AuthProvider>,
    );
    expect(screen.getByTestId("reset-invalid")).toBeInTheDocument();
    missingView.unmount();

    // 3. ResetPassword with valid ?token= verifies and completes password reset
    routerMocks.location = {
      pathname: "/reset-password",
      search: "?token=ifr.valid.reset.token",
    };
    vi.spyOn(api, "get").mockImplementation(async (url: string) => {
      if (url === "/auth/reset-password/verify") {
        return { data: { valid: true } } as never;
      }
      if (url === "/auth/me") {
        return {
          data: {
            id: "u-reset",
            email: "reset@example.in",
            name: "Reset Trader",
            role: "user",
          },
        } as never;
      }
      return { data: null } as never;
    });
    vi.spyOn(api, "post").mockImplementation(async (url: string) => {
      if (url === "/auth/reset-password") {
        return {
          data: {
            ok: true,
            token: "ift.after.reset.token",
            user: {
              id: "u-reset",
              email: "reset@example.in",
              name: "Reset Trader",
              role: "user",
            },
          },
        } as never;
      }
      return { data: {} } as never;
    });

    render(
      <AuthProvider>
        <ResetPassword />
      </AuthProvider>,
    );

    const newPwInput = await screen.findByLabelText(/New password/i);
    const confirmPwInput = screen.getByLabelText(/Confirm password/i);
    fireEvent.change(newPwInput, { target: { value: "NewStrongPass!9" } });
    fireEvent.change(confirmPwInput, { target: { value: "NewStrongPass!9" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Update password/i }));
    });

    await waitFor(() => {
      expect(routerMocks.navMock).toHaveBeenCalledWith("/app", {
        replace: true,
      });
    });
    expect(getLocalSession()?.access_token).toBe("ift.after.reset.token");
  });
});

describe("Server Auth Endpoints: Signup Token, Google Account Hint, Custom Admin, and Reset Flow", () => {
  const tempDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "indifunded-login-fixes-"),
  );
  const storeFile = path.join(tempDir, ".indifunded-store.local");

  const resetRuntime = () => {
    delete (globalThis as Record<string, unknown>)["__indifundedRuntimeStore"];
  };

  async function apiCall(
    method: string,
    routePath: string,
    body?: unknown,
    token?: string,
  ) {
    const { handleApi } = await import("@/server/api-handler");
    const clean = routePath.replace(/^\/+/, "");
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers["authorization"] = `Bearer ${token}`;
    const init: RequestInit = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    const req = new Request(`http://localhost:3000/api/${clean}`, init);
    const res = await handleApi(req, clean.split("?")[0] || "");
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  }

  beforeEach(() => {
    fs.mkdirSync(tempDir, { recursive: true });
    process.env["INDIFUNDED_STORE_FILE"] = storeFile;
    process.env["ADMIN_EMAIL"] = "owner@custom-firm.in";
    process.env["ADMIN_PASSWORD"] = "CustomAdminPass!9";
    resetRuntime();
  });

  afterEach(() => {
    delete process.env["INDIFUNDED_STORE_FILE"];
    delete process.env["ADMIN_EMAIL"];
    delete process.env["ADMIN_PASSWORD"];
    delete process.env["SMTP_HOST"];
    delete process.env["SMTP_PORT"];
    delete process.env["SMTP_USER"];
    delete process.env["SMTP_PASSWORD"];
    vi.restoreAllMocks();
    resetRuntime();
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  it("returns local session token on signup, authenticates custom ADMIN_EMAIL on /auth/local-login, and supports full single-use SMTP password reset", async () => {
    // 1. Signup issues local trader token directly
    const signup = await apiCall("POST", "/auth/signup", {
      name: "Meera Nair",
      email: "meera.nair@example.in",
      password: "InitialPass!123",
      phone: "9876500011",
    });
    expect(signup.status).toBe(200);
    expect(signup.data.auth_mode).toBe("local");
    expect(String(signup.data.token)).toMatch(/^ift\./);
    expect(signup.data.login_password).toBeUndefined();
    expect(signup.data.password_hash).toBeUndefined();

    // 2. Custom ADMIN_EMAIL logs in cleanly via /auth/local-login
    const customAdmin = await apiCall("POST", "/auth/local-login", {
      email: "owner@custom-firm.in",
      password: "CustomAdminPass!9",
    });
    expect(customAdmin.status).toBe(200);
    expect(customAdmin.data.user.role).toBe("admin");
    expect(String(customAdmin.data.token)).toMatch(/^ifa\./);

    // 3. Forgot password without SMTP returns actionable fallback: "none"
    const forgotNoSmtp = await apiCall("POST", "/auth/forgot-password", {
      email: "meera.nair@example.in",
      redirect_to: "http://localhost:3000/reset-password",
    });
    expect(forgotNoSmtp.status).toBe(200);
    expect(forgotNoSmtp.data.ok).toBe(false);
    expect(forgotNoSmtp.data.fallback).toBe("none");

    // 4. Forgot password with SMTP configured sends single-use ifr. reset token
    let sentResetUrl = "";
    vi.spyOn(nodemailer, "createTransport").mockReturnValue({
      sendMail: vi.fn(async (opts: { text?: string; html?: string }) => {
        const match = String(opts.text || opts.html || "").match(
          /token=([^\s"&<]+)/,
        );
        if (match?.[1]) {
          sentResetUrl = decodeURIComponent(match[1]);
        }
        return {
          messageId: "msg-reset-1",
          accepted: ["meera.nair@example.in"],
          rejected: [],
        };
      }),
    } as never);
    process.env["SMTP_HOST"] = "smtp.gmail.com";
    process.env["SMTP_PORT"] = "465";
    process.env["SMTP_USER"] = "noreply@indifunded.com";
    process.env["SMTP_PASSWORD"] = "app-pass-1234";

    const forgotWithSmtp = await apiCall("POST", "/auth/forgot-password", {
      email: "meera.nair@example.in",
      redirect_to: "http://localhost:3000/reset-password",
    });
    expect(forgotWithSmtp.status).toBe(200);
    expect(forgotWithSmtp.data.ok).toBe(true);
    expect(sentResetUrl).toMatch(/^ifr\./);

    // 5. Verify reset token succeeds before use
    const verifyBefore = await apiCall(
      "GET",
      `/auth/reset-password/verify?token=${encodeURIComponent(sentResetUrl)}`,
    );
    expect(verifyBefore.status).toBe(200);
    expect(verifyBefore.data.valid).toBe(true);

    // 6. Reset password updates credentials and returns fresh trader token
    const resetRes = await apiCall("POST", "/auth/reset-password", {
      token: sentResetUrl,
      password: "UpdatedPass!456",
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.data.ok).toBe(true);
    expect(String(resetRes.data.token)).toMatch(/^ift\./);

    // 7. Token is single-use: second verification/reset fails
    const verifyAfter = await apiCall(
      "GET",
      `/auth/reset-password/verify?token=${encodeURIComponent(sentResetUrl)}`,
    );
    expect(verifyAfter.status).toBe(400);

    // 8. Old password fails, new password logs in
    const oldLogin = await apiCall("POST", "/auth/local-login", {
      email: "meera.nair@example.in",
      password: "InitialPass!123",
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await apiCall("POST", "/auth/local-login", {
      email: "meera.nair@example.in",
      password: "UpdatedPass!456",
    });
    expect(newLogin.status).toBe(200);
    expect(newLogin.data.user.email).toBe("meera.nair@example.in");
  });

  it("explains Google Sign-In when a Google-only user attempts password login", async () => {
    const storeRaw = {
      users: [
        {
          id: "fb-only-1",
          email: "googleonly@example.in",
          name: "Google Only",
          auth_provider: "google",
          firebase_uid: "fb-only-1",
          created_at: new Date().toISOString(),
        },
      ],
    };
    fs.writeFileSync(storeFile, JSON.stringify(storeRaw), "utf8");
    resetRuntime();

    const res = await apiCall("POST", "/auth/local-login", {
      email: "googleonly@example.in",
      password: "AnyPassword123",
    });
    expect(res.status).toBe(401);
    expect(String(res.data?.detail || "")).toMatch(/Google Sign-In/i);
  });
});
