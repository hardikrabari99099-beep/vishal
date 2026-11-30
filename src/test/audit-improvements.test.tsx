import React from "react";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

type MockLinkProps = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "children"
> & {
  to?: string;
  children?:
    React.ReactNode | ((state: { isActive: boolean }) => React.ReactNode);
  end?: boolean;
};

const mockUseSEO = vi.fn();
const mockSearchParams = new URLSearchParams("session_id=sess_123");
const mockSetSearchParams = vi.fn();
const mockParams = { slug: "test-post" };
const mockLocation = { pathname: "/", search: "" };
const mockNavigate = vi.fn();

const stableAuthUser = {
  id: "u1",
  name: "Arjun Mehta",
  email: "arjun@example.com",
  phone: "+91 9876543210",
  role: "user",
  kyc: {},
};

const authState = {
  user: stableAuthUser as typeof stableAuthUser | null,
  loading: false,
  signingOut: false,
  login: vi.fn(),
  loginWithGoogle: vi.fn(),
  signup: vi.fn(),
  logout: vi.fn(),
  refresh: vi.fn(),
};

vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, children, ...rest }: MockLinkProps) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {typeof children === "function"
        ? children({ isActive: false })
        : children}
    </a>
  ),
  NavLink: ({ to, children, end: _end, ...rest }: MockLinkProps) => (
    <a href={typeof to === "string" ? to : "#"} {...rest}>
      {typeof children === "function"
        ? children({ isActive: false })
        : children}
    </a>
  ),
  Navigate: ({ to }: { to: string }) => <div data-navigate={to} />,
  Outlet: () => <div data-outlet="" />,
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
  useParams: () => mockParams,
  useLocation: () => mockLocation,
}));

vi.mock("@/lib/useReveal", () => ({
  useReveal: () => {},
}));

vi.mock("@/lib/useSEO", () => ({
  useSEO: (...args: unknown[]) => mockUseSEO(...args),
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => authState,
}));

describe("IndiFunded quality & optimization audit improvements", () => {
  beforeEach(() => {
    mockUseSEO.mockClear();
    authState.user = stableAuthUser;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("hides placeholder GST/CIN/PAN strings in Trust CompanyDetails while keeping verified IDs", async () => {
    const { cleanCompanyId } = await import("@/lib/trust");
    expect(cleanCompanyId("GSTIN — to be added")).toBe("");
    expect(cleanCompanyId("TBD")).toBe("");
    expect(cleanCompanyId("N/A")).toBe("");
    expect(cleanCompanyId("24AABCU9603R1ZM")).toBe("24AABCU9603R1ZM");

    const { CompanyDetails } = await import("@/components/TrustSection");
    const { rerender } = render(
      <CompanyDetails
        company={{
          legal_name: "IndiFunded",
          gst: "GSTIN — to be added",
          cin: "CIN — to be added",
          pan: "PAN — to be added",
        }}
      />,
    );
    expect(screen.queryByText(/to be added/i)).not.toBeInTheDocument();
    expect(screen.queryByText("GST")).not.toBeInTheDocument();

    rerender(
      <CompanyDetails
        company={{
          legal_name: "IndiFunded",
          gst: "24AABCU9603R1ZM",
          cin: "",
          pan: "",
        }}
      />,
    );
    expect(screen.getByText("GST")).toBeInTheDocument();
    expect(screen.getByText("24AABCU9603R1ZM")).toBeInTheDocument();
  });

  it("aligns DEFAULT_PLANS, DEFAULT_SETTINGS WhatsApp contact, and dynamic Rules cards", async () => {
    const { DEFAULT_PLANS } = await import("@/lib/default-plans");
    const { DEFAULT_SETTINGS } = await import("@/lib/default-settings");

    const pro = DEFAULT_PLANS.find((p) => p.id === "plan-pro");
    expect(pro?.features).toContain("12 Trading Days");
    expect(pro?.features).toContain("Scale Up to ₹7,00,000");
    expect(DEFAULT_SETTINGS.social.whatsapp_link).toBe(
      "https://wa.me/917801920564",
    );

    const { api } = await import("@/lib/api");
    vi.spyOn(api, "get").mockResolvedValue({ data: DEFAULT_PLANS } as never);
    const { Rules } = await import("@/views/SimplePages");
    render(<Rules />);

    await waitFor(() => {
      expect(screen.getByTestId("challenge-rule-1")).toBeInTheDocument();
    });
    expect(screen.queryByText(/To be confirmed/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("challenge-rule-1").textContent).toContain(
      "8 Days",
    );
    expect(screen.getByTestId("challenge-rule-2").textContent).toContain(
      "₹7,999",
    );
    expect(screen.getByTestId("challenge-rule-3").textContent).toContain(
      "12 Days",
    );
    expect(screen.getByTestId("challenge-rule-3").textContent).toContain(
      "₹14,999",
    );
  });

  it("prevents duplicate BlogPosting JSON-LD in BlogDetail and marks /payout-request as noindex", async () => {
    const { BlogDetail } = await import("@/views/SimplePages");
    render(
      <BlogDetail
        initialBlog={{
          id: "b1",
          slug: "test-post",
          title: "Test Post",
          excerpt: "Short excerpt",
          content: "Detailed blog body content.",
          author: "IndiFunded",
          created_at: "2026-10-01T00:00:00Z",
        }}
      />,
    );
    expect(mockUseSEO).toHaveBeenCalled();
    const seoArg = mockUseSEO.mock.calls[0][0] as Record<string, unknown>;
    expect(seoArg.jsonLd).toBeUndefined();

    const { Route: PayoutReqRoute } =
      await import("@/routes/_site.payout-request");
    const headResult = PayoutReqRoute.options.head?.({} as never);
    expect(headResult?.meta).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "robots",
          content: "noindex, nofollow",
        }),
      ]),
    );
  });

  it("wires Login privacy policy link, CheckoutSuccess My Accounts CTA, and PayoutRequest validation", async () => {
    authState.user = null;
    const { default: Login } = await import("@/views/Login");
    const loginView = render(<Login />);
    expect(
      screen.getByRole("link", { name: /privacy policy/i }),
    ).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("link", { name: /rules/i })).toHaveAttribute(
      "href",
      "/rules",
    );
    loginView.unmount();

    authState.user = stableAuthUser;
    const { default: CheckoutSuccess } =
      await import("@/views/CheckoutSuccess");
    const { api } = await import("@/lib/api");
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({
      data: { payment_status: "paid", amount_total: 499900, currency: "inr" },
    } as never);
    const { unmount } = render(<CheckoutSuccess />);
    await waitFor(() => {
      expect(screen.getByTestId("checkout-success")).toBeInTheDocument();
    });
    expect(
      screen.getByRole("link", { name: /Open My Accounts/i }),
    ).toHaveAttribute("href", "/app/accounts");
    unmount();

    getSpy.mockResolvedValue({ data: [] } as never);
    const { default: PayoutRequest } = await import("@/views/PayoutRequest");
    const postSpy = vi
      .spyOn(api, "post")
      .mockResolvedValue({ data: {} } as never);
    render(<PayoutRequest />);
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith("/plans");
    });
    expect(screen.getByTestId("pr-account")).toHaveAttribute(
      "placeholder",
      "e.g. IF-10245",
    );

    fireEvent.change(screen.getByTestId("pr-name"), {
      target: { value: "Ravi" },
    });
    fireEvent.change(screen.getByTestId("pr-email"), {
      target: { value: "bad-email" },
    });
    fireEvent.change(screen.getByTestId("pr-phone"), {
      target: { value: "9876543210" },
    });
    fireEvent.change(screen.getByTestId("pr-amount"), {
      target: { value: "10000" },
    });
    fireEvent.click(screen.getByTestId("pr-submit"));
    expect(postSpy).not.toHaveBeenCalled();
  });

  it("validates PAN and payout method in UserPayouts", async () => {
    const { api } = await import("@/lib/api");
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({
      data: { eligible: 0, pending_amount: 0, total_paid: 0, history: [] },
    } as never);
    const putSpy = vi
      .spyOn(api, "put")
      .mockResolvedValue({ data: {} } as never);

    const { default: UserPayouts } = await import("@/views/app/UserPayouts");
    render(<UserPayouts />);
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledWith("/me/payouts");
    });

    const panInput = screen.getByLabelText("PAN");
    fireEvent.change(panInput, { target: { value: "INVALID" } });
    fireEvent.click(screen.getByTestId("kyc-submit"));
    expect(putSpy).not.toHaveBeenCalled();
  });
});
