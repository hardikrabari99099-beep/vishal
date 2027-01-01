import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams, useNavigate } from "@/lib/router-compat";
import { api, formatINR, formatApiError } from "../lib/api";
import { useSEO } from "../lib/useSEO";
import { useReveal } from "../lib/useReveal";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import {
  DEFAULT_FUNDING_PRODUCTS,
  PRODUCT_TYPES,
  normalizeFundingProductsConfig,
} from "../lib/funding-products";
import { DEFAULT_PLANS } from "../lib/default-plans";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { openUpiCheckout } from "../lib/razorpay";
import { buildUpiAppOptions } from "../lib/upi";
import { toast } from "sonner";
import {
  CheckCircle2,
  Rocket,
  Loader2,
  ShieldCheck,
  Sparkles,
  Tag,
  Gift,
  BookOpen,
  ArrowRight,
  Zap,
  Award,
  Clock,
  Copy,
  ChevronDown,
  Smartphone,
} from "lucide-react";
import DrawdownSimulator from "../components/DrawdownSimulator";
import AgreementPreview from "../components/AgreementPreview";

export default function Challenges() {
  const [plans, setPlans] = useState(DEFAULT_PLANS);
  const [fundingCfg, setFundingCfg] = useState(() =>
    normalizeFundingProductsConfig(DEFAULT_FUNDING_PRODUCTS),
  );
  const [programFilter, setProgramFilter] = useState("all"); // all | classic | two_step | instant_one_step | instant | one_step
  const [subType, setSubType] = useState("both"); // both | instant | one_step

  // Instant Funding configurator state
  const [instSize, setInstSize] = useState(100000);
  const [instMode, setInstMode] = useState("intraday");
  const [instCycle, setInstCycle] = useState("biweekly");
  const [openFaqIdx, setOpenFaqIdx] = useState(0);
  const [buyOptionSelling, setBuyOptionSelling] = useState(false);

  const [buying, setBuying] = useState(null);
  const [step, setStep] = useState(1); // 1: details, 2: razorpay QR, 3: success
  const [form, setForm] = useState({
    customer_name: "",
    customer_email: "",
    customer_phone: "",
    coupon_code: "",
    referral_code: "",
  });
  const [couponInfo, setCouponInfo] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [qr, setQr] = useState(null);
  const [qrImgFailed, setQrImgFailed] = useState(false);
  const [qrImgProxyTried, setQrImgProxyTried] = useState(false);
  const [showUpiApps, setShowUpiApps] = useState(false);
  const [utr, setUtr] = useState("");
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [rzpBusy, setRzpBusy] = useState(false);
  const pollRef = useRef(null);
  const [searchParams] = useSearchParams();
  useReveal([plans, fundingCfg, programFilter, subType]);

  useEffect(() => {
    const ref = searchParams.get("ref");
    if (ref) setForm((prev) => ({ ...prev, referral_code: ref.toUpperCase() }));
    const prog = searchParams.get("program");
    if (
      prog === "classic" ||
      prog === "all" ||
      prog === "two_step" ||
      prog === "instant_one_step"
    ) {
      setProgramFilter(prog);
      setSubType("both");
    } else if (prog === "instant" || prog === "one_step") {
      setProgramFilter("instant_one_step");
      setSubType(prog);
    }
  }, [searchParams]);

  useSEO({
    title: "Trading Challenges & Instant Funding India | IndiFunded",
    description:
      "Compare IndiFunded 2-Step Challenges (₹50K–₹10L, from ₹999, up to 90% split), Classic Challenges (70% split), Instant Funding, and 1-Step accounts with one-time INR fees.",
    path: "/challenges",
  });

  const { syncVersion } = useSettings();

  useEffect(() => {
    let alive = true;
    const applyFunding = (rawCfg) => {
      if (!alive || !rawCfg || typeof rawCfg !== "object") return;
      const normalized = normalizeFundingProductsConfig(rawCfg);
      setFundingCfg(normalized);
      setInstMode(
        normalized.instant_funding.default_drawdown_mode || "intraday",
      );
      const firstVisible = normalized.instant_funding.tiers.find(
        (t) => t.enabled && t.public_visible,
      );
      if (firstVisible) {
        setInstSize((prev) => {
          const exists = normalized.instant_funding.tiers.some(
            (t) => t.enabled && t.public_visible && t.size === prev,
          );
          return exists ? prev : firstVisible.size;
        });
      }
    };
    if (typeof window !== "undefined") {
      try {
        const cachedPlans = window.localStorage.getItem("if_plans_cache_v1");
        if (cachedPlans) {
          const parsed = JSON.parse(cachedPlans);
          if (Array.isArray(parsed) && parsed.length > 0) setPlans(parsed);
        }
      } catch {
        // ignore storage errors
      }
      try {
        const cachedFunding = window.localStorage.getItem(
          "if_funding_products_cache_v1",
        );
        if (cachedFunding) {
          applyFunding(JSON.parse(cachedFunding));
        }
      } catch {
        // ignore storage errors
      }
    }
    api
      .get("/plans")
      .then((r) => {
        if (!alive) return;
        if (Array.isArray(r.data) && r.data.length > 0) {
          setPlans(r.data);
          try {
            window.localStorage.setItem(
              "if_plans_cache_v1",
              JSON.stringify(r.data),
            );
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch(() => {});
    api
      .get("/funding-products")
      .then((r) => {
        if (!alive) return;
        applyFunding(r.data);
        try {
          window.localStorage.setItem(
            "if_funding_products_cache_v1",
            JSON.stringify(r.data),
          );
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => {});
    const isTestEnv =
      typeof process !== "undefined" &&
      Boolean(process.env?.["VITEST"] || process.env?.["NODE_ENV"] === "test");
    if (!isTestEnv && typeof window !== "undefined") {
      void import("../lib/firebase")
        .then(
          ({
            fetchPublicPlansFromFirestore,
            fetchPublicSiteConfigFromFirestore,
          }) =>
            Promise.all([
              fetchPublicPlansFromFirestore({ force: syncVersion > 0 }).catch(
                () => [],
              ),
              fetchPublicSiteConfigFromFirestore({
                force: syncVersion > 0,
              }).catch(() => null),
            ]),
        )
        .then(([cloudPlans, cloudSiteCfg]) => {
          if (!alive) return;
          if (Array.isArray(cloudPlans) && cloudPlans.length > 0) {
            setPlans(cloudPlans);
            try {
              window.localStorage.setItem(
                "if_plans_cache_v1",
                JSON.stringify(cloudPlans),
              );
            } catch {
              // ignore storage errors
            }
          }
          const cloudFp = cloudSiteCfg?.funding_products;
          if (cloudFp && typeof cloudFp === "object") {
            applyFunding(cloudFp);
            try {
              window.localStorage.setItem(
                "if_funding_products_cache_v1",
                JSON.stringify(cloudFp),
              );
            } catch {
              // ignore storage errors
            }
          }
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [syncVersion]);

  const { user } = useAuth();
  const nav = useNavigate();

  const instProd = fundingCfg.instant_funding;
  const oneProd = fundingCfg.one_step;
  const twoProd = fundingCfg.two_step;

  const instTiers = useMemo(
    () => (instProd.tiers || []).filter((t) => t.enabled && t.public_visible),
    [instProd.tiers],
  );
  const oneTiers = useMemo(
    () => (oneProd.tiers || []).filter((t) => t.enabled && t.public_visible),
    [oneProd.tiers],
  );
  const twoTiers = useMemo(
    () => (twoProd?.tiers || []).filter((t) => t.enabled && t.public_visible),
    [twoProd?.tiers],
  );

  const selectedInstTier = useMemo(
    () => instTiers.find((t) => t.size === instSize) || instTiers[0] || null,
    [instTiers, instSize],
  );

  const instPrice = selectedInstTier
    ? instMode === "eod"
      ? selectedInstTier.eod_price
      : selectedInstTier.intraday_price
    : 0;
  const instSplit =
    instCycle === "monthly"
      ? instProd.payout_cycles.monthly.profit_split
      : instProd.payout_cycles.biweekly.profit_split;

  const showInstant =
    instProd.enabled && instProd.public_visible && instTiers.length > 0;
  const showOneStep =
    oneProd.enabled && oneProd.public_visible && oneTiers.length > 0;
  const showTwoStep =
    Boolean(twoProd?.enabled) &&
    Boolean(twoProd?.public_visible) &&
    twoTiers.length > 0;

  const openBuy = (p) => {
    if (!user) {
      toast.error("Please sign in to buy a challenge account", {
        position: "bottom-center",
        duration: 4500,
      });
      nav("/login?next=/challenges");
      return;
    }
    setBuying(p);
    setStep(1);
    setCouponInfo(null);
    setQr(null);
    setQrImgFailed(false);
    setQrImgProxyTried(false);
    setUtr("");
    setForm((prev) => ({
      customer_name: user.name || "",
      customer_email: user.email || "",
      customer_phone: user.phone || "",
      coupon_code: "",
      referral_code: prev.referral_code || "",
    }));
  };

  const openInstantBuy = () => {
    if (!selectedInstTier) return;
    openBuy({
      id: `instant-${selectedInstTier.size}-${instMode}-${instCycle}`,
      name: `Instant Funding ${formatINR(selectedInstTier.size)} (${instMode === "eod" ? "EOD" : "Intraday"})`,
      account_size: selectedInstTier.size,
      challenge_fee: instPrice,
      product_type: PRODUCT_TYPES.INSTANT,
      drawdown_mode: instMode,
      payout_cycle: instCycle,
    });
  };

  const openOneStepBuy = (tier) => {
    openBuy({
      id: `one-step-${tier.size}`,
      name: `1-Step Challenge ${formatINR(tier.size)}`,
      account_size: tier.size,
      challenge_fee: tier.price,
      product_type: PRODUCT_TYPES.ONE_STEP,
    });
  };

  const openTwoStepBuy = (tier, withOptionSelling = false) => {
    const enableOs =
      Boolean(withOptionSelling) &&
      Boolean(twoProd?.option_selling_addon_enabled);
    setBuyOptionSelling(enableOs);
    openBuy({
      id: `two-step-${tier.size}`,
      name: `2-Step Challenge ${tier.short_label || formatINR(tier.size)}`,
      account_size: tier.size,
      base_fee: tier.price,
      challenge_fee: tier.price,
      option_selling_price: Number(tier.option_selling_price || 0),
      coupon_eligible: tier.coupon_eligible !== false,
      suggested_coupon: twoProd?.coupon_code || "FIRST10",
      product_type: PRODUCT_TYPES.TWO_STEP,
    });
  };

  const activeBuyingFee = buying
    ? Number(buying.challenge_fee || 0) +
      (buying.product_type === PRODUCT_TYPES.TWO_STEP && buyOptionSelling
        ? Number(buying.option_selling_price || 0)
        : 0)
    : 0;

  const buildOrderPayload = (overrideCouponCode = null) => {
    if (!buying) return {};
    const productPart =
      buying.product_type && buying.product_type !== PRODUCT_TYPES.CLASSIC
        ? {
            product_type: buying.product_type,
            account_size: buying.account_size,
            drawdown_mode: buying.drawdown_mode,
            payout_cycle: buying.payout_cycle,
            option_selling_addon:
              buying.product_type === PRODUCT_TYPES.TWO_STEP
                ? Boolean(buyOptionSelling)
                : undefined,
          }
        : { plan_id: buying.id };
    const resolvedCoupon =
      buying.coupon_eligible === false
        ? null
        : overrideCouponCode != null
          ? String(overrideCouponCode).trim().toUpperCase() || null
          : couponInfo
            ? form.coupon_code.trim().toUpperCase() || null
            : null;
    return {
      ...productPart,
      customer_name: form.customer_name,
      customer_email: form.customer_email,
      customer_phone: form.customer_phone,
      coupon_code: resolvedCoupon,
      referral_code: form.referral_code.trim() || null,
    };
  };

  const applyCoupon = async () => {
    if (buying?.coupon_eligible === false) {
      toast.error("Discount codes cannot be applied to the flat launch price.");
      return;
    }
    if (!form.coupon_code.trim()) {
      toast.error("Enter a coupon code");
      return;
    }
    try {
      setCouponBusy(true);
      const { data } = await api.post("/coupons/validate", {
        code: form.coupon_code.trim(),
        amount: activeBuyingFee,
        discountable_amount: Number(buying.challenge_fee || 0),
        coupon_eligible: buying.coupon_eligible !== false,
        customer_email: form.customer_email.trim() || undefined,
      });
      setCouponInfo(data);
      toast.success(`Coupon applied — ${data.discount_percent}% off`);
    } catch (e) {
      setCouponInfo(null);
      toast.error(formatApiError(e.response?.data?.detail) || "Invalid coupon");
    } finally {
      setCouponBusy(false);
    }
  };
  const removeCoupon = () => {
    setCouponInfo(null);
    setForm({ ...form, coupon_code: "" });
  };

  const proceedToPayment = async () => {
    const cleanName = form.customer_name.trim();
    const cleanEmail = form.customer_email.trim();
    const cleanPhone = form.customer_phone.trim();
    if (!cleanName || !cleanEmail || !cleanPhone) {
      toast.error("Please fill name, email, and phone");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error("Please enter a valid email address");
      return;
    }
    if (cleanPhone.replace(/\D/g, "").length < 10) {
      toast.error("Please enter a valid 10-digit phone number");
      return;
    }
    try {
      setLoading(true);
      setUtr("");
      setQrImgFailed(false);
      setQrImgProxyTried(false);
      setShowUpiApps(false);
      const rawCoupon = form.coupon_code.trim().toUpperCase();
      let validatedCoupon = null;
      if (buying?.coupon_eligible !== false && rawCoupon) {
        const appliedCode = String(couponInfo?.code || "")
          .trim()
          .toUpperCase();
        if (couponInfo && (!appliedCode || appliedCode === rawCoupon)) {
          validatedCoupon = rawCoupon;
        } else {
          try {
            const { data: cData } = await api.post("/coupons/validate", {
              code: rawCoupon,
              amount: activeBuyingFee,
              discountable_amount: Number(buying.challenge_fee || 0),
              coupon_eligible: buying.coupon_eligible !== false,
              customer_email: cleanEmail,
            });
            setCouponInfo(cData);
            validatedCoupon = String(cData?.code || rawCoupon).toUpperCase();
          } catch (ce) {
            setCouponInfo(null);
            toast.error(
              formatApiError(ce.response?.data?.detail) ||
                "Invalid coupon code. Clear or fix it before generating QR.",
            );
            return;
          }
        }
      }
      const { data } = await api.post(
        "/orders/razorpay/create",
        buildOrderPayload(validatedCoupon),
        { timeout: 20000 },
      );
      setQr(data);
      setStep(2);
    } catch (e) {
      toast.error(
        formatApiError(e.response?.data?.detail) ||
          "Could not start payment. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  const openRazorpayGateway = async () => {
    if (rzpBusy) return;
    setRzpBusy(true);
    try {
      const co =
        qr?.razorpay_order_id && qr?.key_id
          ? {
              order_id: qr.order_id,
              razorpay_order_id: qr.razorpay_order_id,
              key_id: qr.key_id,
              amount_paise: qr.amount_paise,
              customer: qr.customer,
              description: qr.description,
            }
          : (
              await api.post("/orders/razorpay/checkout-order", {
                ...buildOrderPayload(),
                order_id: qr?.order_id,
              })
            ).data;

      await openUpiCheckout(
        co,
        async (rsp) => {
          try {
            await api.post("/orders/razorpay/verify", {
              razorpay_order_id: rsp.razorpay_order_id,
              razorpay_payment_id: rsp.razorpay_payment_id,
              razorpay_signature: rsp.razorpay_signature,
            });
            clearInterval(pollRef.current);
            setStep(3);
            toast.success("Payment successful!");
          } catch (e) {
            toast.error(
              formatApiError(e.response?.data?.detail) ||
                "Payment could not be verified. Contact support with your payment ID.",
            );
          } finally {
            setRzpBusy(false);
          }
        },
        () => {
          setRzpBusy(false);
          toast.message(
            "Payment checkout closed. You can retry or scan the QR.",
          );
        },
        (errMsg) => {
          setRzpBusy(false);
          toast.error(errMsg || "Payment failed. Please retry or use UPI QR.");
        },
      );
    } catch (e) {
      setRzpBusy(false);
      toast.error(
        formatApiError(e?.response?.data?.detail) ||
          e?.message ||
          "Could not start Razorpay checkout. Please scan the UPI QR below.",
      );
    }
  };

  const submitUtrPayment = async (e) => {
    e?.preventDefault?.();
    const cleanUtr = utr.trim().toUpperCase().replace(/\s+/g, "");
    if (
      cleanUtr.length < 6 ||
      cleanUtr.length > 40 ||
      !/^[A-Z0-9_-]+$/.test(cleanUtr)
    ) {
      toast.error(
        "Please enter a valid 6–40 character UPI UTR / reference number",
      );
      return;
    }
    try {
      setSubmittingUtr(true);
      await api.post("/orders/upi", {
        ...buildOrderPayload(),
        order_id: qr?.order_id,
        utr: cleanUtr,
      });
      clearInterval(pollRef.current);
      setQr((prev) => ({
        ...(prev || {}),
        utr: cleanUtr,
        utr_submitted: true,
      }));
      setStep(3);
      toast.success("UTR submitted for verification!");
    } catch (e) {
      toast.error(
        formatApiError(e.response?.data?.detail) ||
          "Could not submit UTR. Please try again.",
      );
    } finally {
      setSubmittingUtr(false);
    }
  };

  const qrOrderId = qr?.order_id || "";
  const qrPaymentMode = qr?.payment_mode || "";
  const qrRazorpayOrderId = qr?.razorpay_order_id || "";

  useEffect(() => {
    const shouldPoll =
      step === 2 &&
      Boolean(qrOrderId) &&
      (qrPaymentMode === "razorpay_qr" || Boolean(qrRazorpayOrderId));
    if (!shouldPoll) return undefined;
    pollRef.current = setInterval(async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const { data } = await api.get(`/orders/razorpay/status/${qrOrderId}`);
        if (data.paid) {
          clearInterval(pollRef.current);
          setStep(3);
          toast.success("Payment confirmed!");
        } else if (data.upi_link) {
          setQr((prev) =>
            prev && prev.upi_link !== data.upi_link
              ? {
                  ...prev,
                  upi_link: data.upi_link,
                  upi_link_is_razorpay: Boolean(data.upi_link_is_razorpay),
                }
              : prev,
          );
        }
      } catch (_e) {
        /* keep polling */
      }
    }, 5000);
    return () => clearInterval(pollRef.current);
  }, [step, qrOrderId, qrPaymentMode, qrRazorpayOrderId]);

  useEffect(() => {
    if (!buying && pollRef.current) clearInterval(pollRef.current);
  }, [buying]);

  return (
    <div className="container-xl pt-16 pb-24">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div>
          <div className="chip mb-3">Challenges</div>
          <h1
            className="font-display text-3xl sm:text-4xl md:text-6xl max-w-3xl"
            data-testid="challenges-title"
          >
            Pick your challenge.
          </h1>
          <p className="text-[var(--muted)] mt-3 max-w-xl">
            Choose from IndiFunded 2-Step Challenges (from ₹999), Classic
            Challenges, or Instant / 1-Step accounts. Pay in INR via UPI, card,
            or net banking.
          </p>
        </div>
        <Link
          to="/rules"
          className="btn-ghost rounded-full px-5 py-3 text-sm inline-flex items-center gap-2 shrink-0 self-start md:self-auto border border-[var(--border-hi)] hover:border-[var(--accent)]"
          data-testid="challenges-view-rules-btn"
        >
          <BookOpen size={15} className="text-[var(--accent)]" /> View Rules{" "}
          <ArrowRight size={14} />
        </Link>
      </div>

      {/* Challenge Type Switcher */}
      {(showInstant || showOneStep || showTwoStep) && (
        <div className="flex flex-wrap items-center justify-between gap-3 mt-8">
          <div className="flex flex-wrap gap-2" data-testid="program-switcher">
            {[
              ["all", "All Programs"],
              ["two_step", "2-Step Challenge"],
              ["classic", "IndiFunded Challenges"],
              ["instant_one_step", "Instant / 1-Step"],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setProgramFilter(k);
                  if (k !== "instant_one_step") setSubType("both");
                }}
                data-testid={`program-tab-${k}`}
                className={`px-4 py-2 rounded-full text-xs font-mono uppercase tracking-wider border transition ${
                  programFilter === k
                    ? "bg-[var(--accent)] border-[var(--accent)] text-white"
                    : "bg-[var(--bg-1)] border-[var(--border-hi)] text-[var(--muted)] hover:text-[var(--text)]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {programFilter === "instant_one_step" &&
            showInstant &&
            showOneStep && (
              <div
                className="seg"
                role="tablist"
                aria-label="Instant or 1-Step filter"
              >
                {[
                  ["both", "Both"],
                  ["instant", "Instant"],
                  ["one_step", "1-Step"],
                ].map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSubType(k)}
                    className={`!px-3 !py-1.5 !text-xs ${subType === k ? "is-on" : ""}`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}
        </div>
      )}

      {/* SECTION 1 (PRIMARY): INDIFUNDED CHALLENGES */}
      {(programFilter === "all" || programFilter === "classic") && (
        <section className="mt-10" data-testid="classic-plans-section">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-[var(--emerald)]">
                <Sparkles size={13} /> Track 01 · Flagship Program
              </div>
              <h2 className="font-display text-2xl sm:text-3xl mt-1">
                IndiFunded Challenges
              </h2>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-5 pt-2">
            {plans.map((p, i) => (
              <div
                key={p.id}
                className={`card-panel hover-lift p-8 pt-10 relative ${p.popular ? "glow-border" : ""}`}
                data-testid={`plan-card-${i}`}
              >
                {p.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 md:left-7 md:translate-x-0 text-[10px] tracking-widest font-mono uppercase px-3 py-1 rounded-full bg-[var(--accent)] text-white inline-flex items-center gap-1 shadow-lg whitespace-nowrap z-10">
                    <Sparkles size={10} /> Best Value
                  </div>
                )}
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-[var(--muted-2)] font-mono">
                      {p.name}
                    </div>
                    <div className="font-display text-4xl mt-2">
                      {formatINR(p.account_size)}
                    </div>
                    <div className="text-xs text-[var(--muted)] mt-1">
                      Funded Account
                    </div>
                  </div>
                  <Rocket className="text-[var(--accent)]" size={20} />
                </div>
                <p className="text-sm text-[var(--muted)] mt-4 leading-relaxed">
                  {p.description}
                </p>
                <div className="mt-6 pt-6 border-t border-[var(--border)] space-y-2.5">
                  {p.features?.map((f, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2 text-sm text-[var(--text)]/90"
                    >
                      <CheckCircle2
                        size={14}
                        className="mt-1 text-[var(--emerald)] shrink-0"
                      />
                      {f}
                    </div>
                  ))}
                  <div className="grid grid-cols-2 gap-3 pt-3 text-xs">
                    <div>
                      <div className="text-[var(--muted-2)]">Profit Target</div>
                      <div className="text-[var(--text)] font-mono">
                        {p.profit_target_points} pts
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--muted-2)]">Max Loss</div>
                      <div className="text-[var(--text)] font-mono">
                        {p.max_loss_limit}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--muted-2)]">Min Days</div>
                      <div className="text-[var(--text)] font-mono">
                        {p.min_trading_days}
                      </div>
                    </div>
                    <div>
                      <div className="text-[var(--muted-2)]">Total Days</div>
                      <div className="text-[var(--text)] font-mono">
                        {p.total_trading_days}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-end justify-between mt-8">
                  <div>
                    <div className="text-xs text-[var(--muted-2)]">
                      Challenge Fee
                    </div>
                    <div className="flex items-baseline gap-2 mt-1">
                      <div className="font-display text-3xl text-[var(--text)]">
                        {formatINR(p.challenge_fee)}
                      </div>
                      {p.original_price &&
                        p.original_price > p.challenge_fee && (
                          <>
                            <div className="text-sm text-[var(--muted-2)] line-through">
                              {formatINR(p.original_price)}
                            </div>
                            <div className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[rgba(41,211,154,0.15)] text-[var(--accent)]">
                              -
                              {Math.round(
                                ((p.original_price - p.challenge_fee) /
                                  p.original_price) *
                                  100,
                              )}
                              %
                            </div>
                          </>
                        )}
                    </div>
                  </div>
                  <button
                    onClick={() => openBuy(p)}
                    className="btn-amber rounded-full px-6 py-3 text-sm"
                    data-testid={`plan-buy-${i}`}
                  >
                    Buy Now
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SECTION 1B: 2-STEP CHALLENGE */}
      {showTwoStep &&
        (programFilter === "all" || programFilter === "two_step") && (
          <section
            id="two-step-plans"
            className="mt-12 space-y-6"
            data-testid="two-step-section"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-[var(--emerald)]">
                  <ShieldCheck size={13} /> 2-Step Evaluation ·{" "}
                  {twoProd.phase1_profit_target_pct}% then{" "}
                  {twoProd.phase2_profit_target_pct}% · Up to{" "}
                  {twoProd.profit_split}% Split
                </div>
                <h2 className="font-display text-2xl sm:text-3xl mt-1">
                  {twoProd.name}
                </h2>
                <p className="text-sm text-[var(--muted)] mt-1 max-w-2xl">
                  All prices include 18% GST. One-time fee with no subscription
                  or renewal.
                </p>
              </div>
              <div className="text-xs font-mono text-[var(--accent)] px-3 py-1.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)]">
                Code {twoProd.coupon_code || "FIRST10"} ·{" "}
                {twoProd.coupon_discount_pct ?? 10}% off ₹1L–₹10L
              </div>
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block card-panel glow-border overflow-x-auto tabular-nums">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
                    <th className="py-4 px-5">Account size</th>
                    <th className="py-4 px-4">Profit target</th>
                    <th className="py-4 px-4">Max daily loss</th>
                    <th className="py-4 px-4">Max drawdown</th>
                    <th className="py-4 px-4">Fee</th>
                    <th className="py-4 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {twoTiers.map((tier) => {
                    const p1Target = Math.round(
                      (tier.size * (twoProd.phase1_profit_target_pct ?? 8)) /
                        100,
                    );
                    const dailyAmt = Math.round(
                      (tier.size * (twoProd.daily_loss_limit_pct ?? 5)) / 100,
                    );
                    const maxDdAmt = Math.round(
                      (tier.size * (twoProd.overall_loss_limit_pct ?? 10)) /
                        100,
                    );
                    const isFlatLaunch = tier.coupon_eligible === false;
                    return (
                      <tr
                        key={tier.size}
                        className="hover:bg-[var(--bg-1)]/60 transition-colors"
                        data-testid={`two-step-row-${tier.size}`}
                      >
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-display text-xl text-[var(--text)]">
                              {tier.short_label || formatINR(tier.size)}
                            </span>
                            {tier.badge && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--emerald)] border border-[var(--emerald)]/30">
                                {tier.badge}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="font-mono font-semibold text-[var(--text)]">
                            {formatINR(p1Target)}
                          </div>
                          <div className="text-[11px] text-[var(--muted-2)]">
                            {twoProd.phase1_profit_target_pct ?? 8}% then{" "}
                            {twoProd.phase2_profit_target_pct ?? 5}%
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="font-mono font-semibold text-[var(--text)]">
                            {formatINR(dailyAmt)}
                          </div>
                          <div className="text-[11px] text-[var(--muted-2)]">
                            {twoProd.daily_loss_limit_pct ?? 5}%
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="font-mono font-semibold text-[var(--text)]">
                            {formatINR(maxDdAmt)}
                          </div>
                          <div className="text-[11px] text-[var(--muted-2)]">
                            {twoProd.overall_loss_limit_pct ?? 10}%
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          {isFlatLaunch ? (
                            <>
                              <div className="font-display text-xl text-[var(--emerald)]">
                                {formatINR(tier.price)}
                              </div>
                              <div className="text-[11px] text-[var(--muted-2)]">
                                flat price
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="flex items-baseline gap-2">
                                <span className="text-sm text-[var(--muted-2)] line-through font-mono">
                                  {formatINR(tier.price)}
                                </span>
                                <span className="font-display text-xl text-[var(--emerald)]">
                                  {formatINR(
                                    tier.discounted_price ?? tier.price,
                                  )}
                                </span>
                              </div>
                              <div className="text-[11px] text-[var(--muted-2)]">
                                {twoProd.coupon_discount_pct ?? 10}% off ·{" "}
                                {twoProd.coupon_code || "FIRST10"} · once per
                                trader
                              </div>
                            </>
                          )}
                        </td>
                        <td className="py-4 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => openTwoStepBuy(tier, false)}
                            className="btn-amber rounded-full px-5 py-2.5 text-xs font-semibold"
                            data-testid={`two-step-buy-${tier.size}`}
                          >
                            Start
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="grid sm:grid-cols-2 gap-4 md:hidden tabular-nums">
              {twoTiers.map((tier) => {
                const p1Target = Math.round(
                  (tier.size * (twoProd.phase1_profit_target_pct ?? 8)) / 100,
                );
                const dailyAmt = Math.round(
                  (tier.size * (twoProd.daily_loss_limit_pct ?? 5)) / 100,
                );
                const maxDdAmt = Math.round(
                  (tier.size * (twoProd.overall_loss_limit_pct ?? 10)) / 100,
                );
                const isFlatLaunch = tier.coupon_eligible === false;
                return (
                  <div
                    key={tier.size}
                    className="card-panel p-5 space-y-4"
                    data-testid={`two-step-card-${tier.size}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display text-2xl text-[var(--text)]">
                            {tier.short_label || formatINR(tier.size)}
                          </span>
                          {tier.badge && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase bg-[var(--accent-soft)] text-[var(--emerald)]">
                              {tier.badge}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--muted-2)] mt-0.5">
                          2-Step Challenge
                        </div>
                      </div>
                      <div className="text-right">
                        {isFlatLaunch ? (
                          <>
                            <div className="font-display text-xl text-[var(--emerald)]">
                              {formatINR(tier.price)}
                            </div>
                            <div className="text-[10px] text-[var(--muted-2)]">
                              flat price
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="text-xs text-[var(--muted-2)] line-through font-mono">
                              {formatINR(tier.price)}
                            </div>
                            <div className="font-display text-xl text-[var(--emerald)]">
                              {formatINR(tier.discounted_price ?? tier.price)}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border)] text-xs">
                      <div>
                        <div className="text-[var(--muted-2)]">Target</div>
                        <div className="font-mono font-semibold text-[var(--text)]">
                          {formatINR(p1Target)}
                        </div>
                        <div className="text-[10px] text-[var(--muted-2)]">
                          {twoProd.phase1_profit_target_pct ?? 8}% then{" "}
                          {twoProd.phase2_profit_target_pct ?? 5}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--muted-2)]">Daily loss</div>
                        <div className="font-mono font-semibold text-[var(--text)]">
                          {formatINR(dailyAmt)}
                        </div>
                        <div className="text-[10px] text-[var(--muted-2)]">
                          {twoProd.daily_loss_limit_pct ?? 5}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--muted-2)]">Max DD</div>
                        <div className="font-mono font-semibold text-[var(--text)]">
                          {formatINR(maxDdAmt)}
                        </div>
                        <div className="text-[10px] text-[var(--muted-2)]">
                          {twoProd.overall_loss_limit_pct ?? 10}%
                        </div>
                      </div>
                    </div>
                    {!isFlatLaunch && (
                      <div className="text-[11px] font-mono text-[var(--muted-2)]">
                        {twoProd.coupon_discount_pct ?? 10}% off ·{" "}
                        {twoProd.coupon_code || "FIRST10"} · once per trader
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => openTwoStepBuy(tier, false)}
                      className="btn-amber rounded-full px-5 py-2.5 text-xs font-semibold w-full"
                    >
                      Start
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Trust Highlights Strip */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-[var(--text)]/90">
              {[
                "Registered Indian company · CIN and GSTIN you can verify",
                "Full refund within 7 days if no trade is placed",
                "Fee refunded with your third payout",
                "GST tax invoice on every order",
                "Pay by UPI, card or net banking · payouts in INR",
                "Live chat support · Hindi & English",
              ].map((item) => (
                <div
                  key={item}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] px-3.5 py-2.5"
                >
                  <CheckCircle2
                    size={14}
                    className="text-[var(--emerald)] shrink-0"
                  />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </section>
        )}

      {/* SECTION 2: INSTANT FUNDING */}
      {showInstant &&
        (programFilter === "all" ||
          (programFilter === "instant_one_step" &&
            (subType === "both" || subType === "instant"))) && (
          <section className="mt-12" data-testid="instant-funding-section">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-[var(--muted-2)]">
                  <Zap size={13} className="text-[var(--emerald)]" /> Track 02 ·
                  Instant / 1-Step · Immediate Funded
                </div>
                <h2 className="font-display text-2xl sm:text-3xl mt-1">
                  {instProd.name}
                </h2>
              </div>
            </div>

            <div className="card-panel glow-border p-6 md:p-8 space-y-6">
              {/* Step 1: Capital Size */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)] mb-2.5">
                  1. Choose Funded Account Capital
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {instTiers.map((t) => {
                    const selected = selectedInstTier?.size === t.size;
                    const p =
                      instMode === "eod" ? t.eod_price : t.intraday_price;
                    return (
                      <button
                        key={t.size}
                        type="button"
                        onClick={() => setInstSize(t.size)}
                        data-testid={`instant-size-${t.size}`}
                        className={`p-3.5 rounded-xl border text-left transition tabular-nums ${
                          selected
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-hi)] bg-[var(--bg-1)] hover:border-[var(--accent)]/50"
                        }`}
                      >
                        <div className="font-display text-lg text-[var(--text)]">
                          {formatINR(t.size)}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--emerald)] mt-1">
                          Fee {formatINR(p)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2 & 3: Drawdown Mode + Payout Cycle */}
              <div className="grid md:grid-cols-2 gap-5">
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)] mb-2.5">
                    2. Choose Trailing Drawdown Option (
                    {instProd.trailing_drawdown_pct}% Trailing)
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      {
                        id: "intraday",
                        title: "Intraday Trailing",
                        desc: "Trails live intraday peak equity continuously.",
                        price: selectedInstTier?.intraday_price,
                      },
                      {
                        id: "eod",
                        title: "EOD Trailing",
                        desc: "Floor updates strictly at end-of-day settled close.",
                        price: selectedInstTier?.eod_price,
                      },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setInstMode(m.id)}
                        data-testid={`instant-mode-${m.id}`}
                        className={`p-4 rounded-xl border text-left transition tabular-nums ${
                          instMode === m.id
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-hi)] bg-[var(--bg-1)] hover:border-[var(--accent)]/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[var(--text)]">
                            {m.title}
                          </span>
                          <span className="font-mono text-xs text-[var(--emerald)]">
                            {formatINR(m.price || 0)}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
                          {m.desc}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)] mb-2.5">
                    3. Choose Payout Schedule &amp; Profit Split
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      {
                        id: "biweekly",
                        title: "8-Day Payout",
                        split: instProd.payout_cycles.biweekly.profit_split,
                        desc: `Every ${instProd.payout_cycles.biweekly.interval_days} days`,
                      },
                      {
                        id: "monthly",
                        title: "15-Day Payout",
                        split: instProd.payout_cycles.monthly.profit_split,
                        desc: `Every ${instProd.payout_cycles.monthly.interval_days} days`,
                      },
                    ].map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setInstCycle(c.id)}
                        data-testid={`instant-cycle-${c.id}`}
                        className={`p-4 rounded-xl border text-left transition tabular-nums ${
                          instCycle === c.id
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-hi)] bg-[var(--bg-1)] hover:border-[var(--accent)]/50"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-[var(--text)]">
                            {c.title}
                          </span>
                          <span className="font-mono text-xs text-[var(--emerald)]">
                            {c.split}%
                          </span>
                        </div>
                        <p className="text-xs text-[var(--muted)] mt-1.5">
                          {c.desc}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Instant Rules Summary + Buy CTA */}
              <div className="pt-5 border-t border-[var(--border)] flex flex-col lg:flex-row lg:items-center justify-between gap-6 tabular-nums">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1 text-xs">
                  <div>
                    <div className="text-[var(--muted-2)]">
                      Daily Loss Limit
                    </div>
                    <div className="font-mono text-[var(--text)] font-semibold mt-0.5">
                      {instProd.daily_loss_limit_pct}% Max Daily
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--muted-2)]">
                      Trailing Drawdown
                    </div>
                    <div className="font-mono text-[var(--text)] font-semibold mt-0.5">
                      {instProd.trailing_drawdown_pct}% (
                      {instMode.toUpperCase()})
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--muted-2)]">Profit Buffer</div>
                    <div className="font-mono text-[var(--text)] font-semibold mt-0.5">
                      First {instProd.buffer_pct}% Reserved
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--muted-2)]">
                      Evaluation Target
                    </div>
                    <div className="font-mono text-[var(--emerald)] font-semibold mt-0.5">
                      None · Live Immediately
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between lg:justify-end gap-5 shrink-0">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-[var(--muted-2)]">
                      Instant Activation · {instSplit}% Split
                    </div>
                    <div
                      className="font-display text-3xl text-[var(--text)]"
                      data-testid="instant-selected-price"
                    >
                      {formatINR(instPrice)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={openInstantBuy}
                    className="btn-amber rounded-full px-6 py-3 text-sm font-semibold"
                    data-testid="instant-buy-btn"
                  >
                    Get Funded Now
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

      {/* SECTION 3: 1-STEP CHALLENGE */}
      {showOneStep &&
        (programFilter === "all" ||
          (programFilter === "instant_one_step" &&
            (subType === "both" || subType === "one_step"))) && (
          <section className="mt-12" data-testid="one-step-section">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-[var(--accent)]">
                  <Award size={13} /> Track 02 · Instant / 1-Step ·{" "}
                  {oneProd.profit_target_pct}% Target · No Time Limit
                </div>
                <h2 className="font-display text-2xl sm:text-3xl mt-1">
                  {oneProd.name}
                </h2>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {oneTiers.map((tier) => (
                <div
                  key={tier.size}
                  className="card-panel hover-lift p-7 flex flex-col justify-between tabular-nums"
                  data-testid={`one-step-card-${tier.size}`}
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-xs uppercase tracking-wider text-[var(--muted-2)] font-mono">
                          1-Step Challenge
                        </div>
                        <div className="font-display text-3xl mt-1.5">
                          {formatINR(tier.size)}
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase bg-[var(--accent-soft)] text-[var(--emerald)]">
                        {oneProd.profit_split}% Split
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-5 mt-5 border-t border-[var(--border)] text-xs">
                      <div>
                        <div className="text-[var(--muted-2)]">
                          Profit Target
                        </div>
                        <div className="text-[var(--text)] font-mono">
                          {oneProd.profit_target_pct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--muted-2)]">
                          Daily Loss Limit
                        </div>
                        <div className="text-[var(--text)] font-mono">
                          {oneProd.daily_loss_limit_pct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--muted-2)]">
                          Max Overall Loss
                        </div>
                        <div className="text-[var(--text)] font-mono">
                          {oneProd.overall_loss_limit_pct}%
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--muted-2)]">
                          Min Trading Days
                        </div>
                        <div className="text-[var(--text)] font-mono">
                          {oneProd.min_trading_days} Days
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-1.5 text-xs text-[var(--emerald)]">
                      <Clock size={12} /> No maximum time limit · Auto-funded
                      upon pass
                    </div>
                  </div>

                  <div className="flex items-end justify-between mt-7 pt-4 border-t border-[var(--border)]">
                    <div>
                      <div className="text-xs text-[var(--muted-2)]">
                        1-Step Fee
                      </div>
                      <div className="font-display text-2xl text-[var(--text)] mt-0.5">
                        {formatINR(tier.price)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openOneStepBuy(tier)}
                      className="btn-amber rounded-full px-5 py-2.5 text-xs font-semibold"
                      data-testid={`one-step-buy-${tier.size}`}
                    >
                      Buy Now
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

      {/* OPTION SELLING ADD-ON */}
      {showTwoStep && twoProd?.option_selling_addon_enabled && (
        <section
          className="mt-14 card-panel glow-border p-6 md:p-8"
          aria-labelledby="option-selling-heading"
          data-testid="option-selling-addon-section"
        >
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-[var(--accent)]">
                <Sparkles size={13} /> Add-on · New
              </div>
              <h2
                id="option-selling-heading"
                className="font-display text-2xl sm:text-3xl text-[var(--text)]"
              >
                Option Selling: sell options on the same account.
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Sell calls and puts to open, with broker-style margin: a hedged
                spread needs only its maximum loss, not two naked legs. Basket
                orders place a whole strategy at once.
              </p>
              <ul className="space-y-2 text-sm text-[var(--text)]/90">
                {[
                  "Sell to open on NIFTY, BANK NIFTY and FIN NIFTY",
                  "Broker-style margin with the hedge benefit",
                  "Basket orders and strategy templates",
                  "Same rules, same profit split, same account",
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <CheckCircle2
                      size={15}
                      className="text-[var(--emerald)] mt-0.5 shrink-0"
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                A one-time fee per account. Add it at checkout, or later from
                your dashboard to an account you already have. It carries over
                to your next phase and your funded account. On ₹50K and ₹1L
                accounts, selling means hedged strategies such as spreads.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const fallbackTier =
                      twoTiers.find((t) => t.size === 100000) || twoTiers[0];
                    if (fallbackTier) openTwoStepBuy(fallbackTier, true);
                  }}
                  className="btn-amber rounded-full px-6 py-3 text-xs font-semibold"
                  data-testid="option-selling-start-btn"
                >
                  Start a challenge with it
                </button>
                <Link
                  to="/rules"
                  className="btn-ghost rounded-full px-5 py-3 text-xs border border-[var(--border-hi)] hover:border-[var(--accent)]"
                >
                  Option-selling rules
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] overflow-hidden tabular-nums">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
                    <th className="py-3 px-4">Account size</th>
                    <th className="py-3 px-4 text-right">Add-on (incl. GST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {twoTiers.map((tier) => (
                    <tr key={tier.size}>
                      <td className="py-3 px-4 font-mono font-semibold text-[var(--text)]">
                        {tier.short_label || formatINR(tier.size)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[var(--emerald)] font-semibold">
                        {formatINR(tier.option_selling_price || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* INCLUDED IN EVERY CHALLENGE */}
      <section
        className="mt-14 glass-card p-6 md:p-8 space-y-5"
        aria-labelledby="included-in-every-challenge-heading"
      >
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-widest text-[var(--emerald)]">
            <ShieldCheck size={13} /> Included in every challenge
          </div>
          <h2
            id="included-in-every-challenge-heading"
            className="font-display text-2xl sm:text-3xl text-[var(--text)] mt-1"
          >
            What you get for the fee.
          </h2>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 text-sm text-[var(--text)]/90">
          {[
            "A funded account after you pass, or straight away on Instant",
            "Payouts of up to 90% of profit, paid to your UPI or bank in INR",
            "Your fee back with your third payout on that account",
            "The IndiFunded Web platform, with Lightning mode, for as long as the account is active",
            "Targets and loss limits tracked live on every trade",
            "The IndiFunded Score, daily results and a trade journal",
            "A certificate for every challenge you pass",
            "Live chat and email support, in Hindi and English",
          ].map((item) => (
            <div
              key={item}
              className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] px-4 py-3"
            >
              <CheckCircle2
                size={15}
                className="text-[var(--emerald)] mt-0.5 shrink-0"
              />
              <span>{item}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-[var(--muted)] leading-relaxed max-w-4xl">
          The fee is a one-time charge for the challenge and the account. It is
          not a deposit and is never traded; funded accounts hold simulated
          capital. Payments are processed securely by our payment partners; we
          never see or store your full card details.
        </p>
        <div className="flex flex-wrap gap-3">
          <a
            href="#two-step-plans"
            className="btn-amber rounded-full px-6 py-2.5 text-xs font-semibold"
          >
            Get funded
          </a>
          <Link
            to="/refund-policy"
            className="btn-ghost rounded-full px-5 py-2.5 text-xs border border-[var(--border-hi)] hover:border-[var(--accent)]"
          >
            Refund policy
          </Link>
        </div>
      </section>

      {/* Factual Track Overview & Internal Links */}
      <section
        className="mt-14 glass-card p-6 md:p-8"
        aria-labelledby="challenges-overview-heading"
      >
        <h2
          id="challenges-overview-heading"
          className="font-display text-2xl text-[var(--text)]"
        >
          How IndiFunded Programs Compare for Indian Market Traders
        </h2>
        <p className="text-sm text-[var(--muted)] mt-2.5 leading-relaxed max-w-4xl">
          IndiFunded offers INR-denominated proprietary trading programs
          operated by BRVS Education Pvt Ltd with one-time challenge fees via
          UPI, card, or net banking and zero recurring subscriptions:
        </p>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 mt-5 text-sm">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-1)] p-4">
            <h3 className="font-display text-base text-[var(--text)]">
              2-Step Challenge
            </h3>
            <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
              ₹50K to ₹10L (starting ₹999 launch price). Phase 1 is 8%, Phase 2
              is 5%, 5% max daily loss, 10% max drawdown, no time limit, and up
              to 90% profit split.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-1)] p-4">
            <h3 className="font-display text-base text-[var(--text)]">
              Track 01 · IndiFunded Classic
            </h3>
            <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
              Point-based evaluation on NIFTY and BANK NIFTY intraday option
              buying (₹1L–₹7L). Earn a 70% profit split once funded across
              Zerodha, Angel One, Dhan, Upstox, ATS, or the IndiFunded Web
              Terminal.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-1)] p-4">
            <h3 className="font-display text-base text-[var(--text)]">
              Track 02 · Instant Funding
            </h3>
            <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
              Immediate funded accounts from ₹50,000 to ₹10,00,000 with no
              evaluation target. Features a 3% daily loss limit, 5% Intraday or
              EOD trailing drawdown, 3% profit buffer, and 80% (8-day) or 90%
              (15-day) profit split.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-1)] p-4">
            <h3 className="font-display text-base text-[var(--text)]">
              Track 02 · 1-Step Challenge
            </h3>
            <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
              Single-phase evaluation from ₹1,00,000 to ₹10,00,000 with a 10%
              profit target, 3% daily loss limit, 6% overall loss limit, minimum
              3 trading days, no maximum time limit, and an 80% profit split.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 mt-6 text-xs font-mono">
          <Link
            to="/rules"
            className="px-4 py-2 rounded-full border border-[var(--border-hi)] hover:border-[var(--accent)] transition-colors"
          >
            Read Full Trading Rules
          </Link>
          <Link
            to="/how-it-works"
            className="px-4 py-2 rounded-full border border-[var(--border-hi)] hover:border-[var(--accent)] transition-colors"
          >
            4-Step Funding Process
          </Link>
          <Link
            to="/payouts"
            className="px-4 py-2 rounded-full border border-[var(--border-hi)] hover:border-[var(--accent)] transition-colors"
          >
            Payout Policy &amp; Withdrawals
          </Link>
          <Link
            to="/verify-payout"
            className="px-4 py-2 rounded-full border border-[var(--border-hi)] hover:border-[var(--accent)] transition-colors"
          >
            Verify a Payout Certificate
          </Link>
          <Link
            to="/faq"
            className="px-4 py-2 rounded-full border border-[var(--border-hi)] hover:border-[var(--accent)] transition-colors"
          >
            Trading FAQs
          </Link>
        </div>
      </section>

      {/* PRICING & CHALLENGE FAQS */}
      <section
        className="mt-14 space-y-4"
        aria-labelledby="pricing-faq-heading"
      >
        <h2
          id="pricing-faq-heading"
          className="font-display text-2xl sm:text-3xl text-[var(--text)]"
        >
          Pricing &amp; Challenge FAQs
        </h2>
        <div className="divide-y divide-[var(--border)] card-panel overflow-hidden">
          {[
            {
              q: "What does the fee include?",
              a: "A funded account (after the challenge, or straight away on Instant) on the IndiFunded Web platform; real-time tracking of your targets and loss limits; the IndiFunded Score and trade analytics after every session; a certificate when you pass; payouts once funded; and live chat and email support. It is a one-time fee with no subscription or renewal. Every order gets a GST tax invoice from BRVS Education Pvt Ltd.",
            },
            {
              q: "Do your prices include GST?",
              a: "Yes. Every price on this site includes 18% GST. The figure on the price table is the full amount charged; nothing is added at checkout. Your invoice shows the taxable value and the tax separately.",
            },
            {
              q: "Do I get my challenge fee back?",
              a: "Yes, once you are earning. For any account bought on or after 14 September 2026, when the third payout on that account is paid we refund the fee you paid for it: the amount actually charged, including GST, after any discount code or points. It goes to the same verified UPI ID or bank account as your payouts, and it applies to every account, including the ₹999 Starter. Payouts are not guaranteed, so neither is reaching the third one.",
            },
            {
              q: "Can I get a refund?",
              a: "Yes. You get a full refund if you ask within 7 days of purchase and no trade has been placed on the account. Once a trade is placed the fee has been used and is not refundable, except that we refund it with your third payout on that account. Approved refunds go back to your original payment method within 5–7 business days. See the Refund & Cancellation Policy for details.",
            },
            {
              q: "How fast do I get my account after paying?",
              a: "Usually within minutes. Your account appears in the trader dashboard and your login details are emailed to you as soon as the payment is confirmed, and always within 24 hours. If you have not received access within 24 hours, write to us and we will fix it or refund you in full.",
            },
            {
              q: "What happens if I fail a challenge?",
              a: "Breaking a loss limit ends that account, and that is all. You never owe anything beyond the fee. You get a personal code for 25% off a retry of the same challenge, valid for 7 days, and your trade journal stays in your dashboard so you can see exactly what went wrong.",
            },
          ].map((faq, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={faq.q} className="bg-[var(--bg-1)]/40">
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-[var(--bg-1)] transition-colors"
                >
                  <span className="font-display text-base text-[var(--text)]">
                    {faq.q}
                  </span>
                  <ChevronDown
                    size={16}
                    className={`text-[var(--muted-2)] shrink-0 transition-transform ${
                      isOpen ? "rotate-180 text-[var(--accent)]" : ""
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-[var(--muted)] leading-relaxed">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* INTERACTIVE DRAWDOWN & PAYOUT SIMULATOR + AGREEMENT PREVIEW */}
      <section className="container-xl mt-16 space-y-10">
        <DrawdownSimulator />
        <AgreementPreview />
      </section>

      {/* CHECKOUT DIALOG */}
      <Dialog open={!!buying} onOpenChange={(o) => !o && setBuying(null)}>
        <DialogContent
          className="bg-[var(--bg-2)] border-[var(--border)] text-[var(--text)] max-w-xl max-h-[90vh] overflow-y-auto"
          data-testid="checkout-dialog"
        >
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {step === 1 && `Checkout — ${buying?.name}`}
              {step === 2 && "Scan & Pay"}
              {step === 3 && "Payment successful"}
            </DialogTitle>
          </DialogHeader>

          {step === 1 && (
            <div className="space-y-4">
              <div className="card-panel p-4 flex justify-between">
                <div>
                  <div className="text-xs text-[var(--muted-2)]">
                    Account Size
                  </div>
                  <div className="font-display text-xl">
                    {buying && formatINR(buying.account_size)}
                  </div>
                  {buying?.product_type === PRODUCT_TYPES.INSTANT && (
                    <div className="text-[11px] font-mono text-[var(--emerald)] mt-0.5">
                      {buying.drawdown_mode?.toUpperCase()} DD ·{" "}
                      {buying.payout_cycle} payout
                    </div>
                  )}
                  {buying?.product_type === PRODUCT_TYPES.TWO_STEP && (
                    <div className="text-[11px] font-mono text-[var(--emerald)] mt-0.5">
                      Phase 1: {twoProd?.phase1_profit_target_pct ?? 8}% · Phase
                      2: {twoProd?.phase2_profit_target_pct ?? 5}%
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-xs text-[var(--muted-2)]">Fee</div>
                  <div className="font-display text-xl text-[var(--accent)]">
                    {couponInfo
                      ? formatINR(couponInfo.final_amount)
                      : buying && formatINR(activeBuyingFee)}
                  </div>
                  {couponInfo && (
                    <div className="text-[10px] text-[var(--muted-2)] line-through mt-0.5">
                      {buying && formatINR(activeBuyingFee)}
                    </div>
                  )}
                </div>
              </div>

              {buying?.product_type === PRODUCT_TYPES.TWO_STEP &&
                twoProd?.option_selling_addon_enabled &&
                Number(buying?.option_selling_price || 0) > 0 && (
                  <label className="flex items-start gap-3 rounded-xl border border-[var(--border-hi)] bg-[var(--bg-1)] p-3.5 cursor-pointer hover:border-[var(--accent)]/60 transition">
                    <input
                      type="checkbox"
                      checked={buyOptionSelling}
                      onChange={(e) => {
                        setBuyOptionSelling(e.target.checked);
                        setCouponInfo(null);
                      }}
                      className="mt-1 accent-[var(--accent)]"
                      data-testid="checkout-option-selling-toggle"
                    />
                    <div className="flex-1 text-xs leading-relaxed">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text)]">
                          Add Option Selling (incl. GST)
                        </span>
                        <span className="font-mono font-semibold text-[var(--emerald)]">
                          +{formatINR(buying.option_selling_price)}
                        </span>
                      </div>
                      <p className="text-[var(--muted)] mt-0.5">
                        One-time add-on to sell calls/puts with broker-style
                        hedge margin and basket orders. Carries over to Phase 2
                        and Funded.
                      </p>
                    </div>
                  </label>
                )}
              <div>
                <Label htmlFor="checkout-name">Full Name</Label>
                <Input
                  id="checkout-name"
                  data-testid="checkout-name"
                  value={form.customer_name}
                  onChange={(e) =>
                    setForm({ ...form, customer_name: e.target.value })
                  }
                  className="bg-[var(--bg-1)] border-[var(--border-hi)] mt-2"
                />
              </div>
              <div>
                <Label htmlFor="checkout-email">Email</Label>
                <Input
                  id="checkout-email"
                  data-testid="checkout-email"
                  type="email"
                  value={form.customer_email}
                  onChange={(e) =>
                    setForm({ ...form, customer_email: e.target.value })
                  }
                  className="bg-[var(--bg-1)] border-[var(--border-hi)] mt-2"
                />
              </div>
              <div>
                <Label htmlFor="checkout-phone">Phone (WhatsApp)</Label>
                <Input
                  id="checkout-phone"
                  type="tel"
                  data-testid="checkout-phone"
                  value={form.customer_phone}
                  onChange={(e) =>
                    setForm({ ...form, customer_phone: e.target.value })
                  }
                  placeholder="+91 "
                  className="bg-[var(--bg-1)] border-[var(--border-hi)] mt-2"
                />
              </div>

              {/* COUPON */}
              <div>
                <Label
                  htmlFor="coupon-input"
                  className="flex items-center gap-1.5"
                >
                  <Tag size={12} /> Coupon Code{" "}
                  <span className="text-[var(--muted-2)] text-xs">
                    (optional)
                  </span>
                </Label>
                {buying?.coupon_eligible === false ? (
                  <div className="mt-2 rounded-lg border border-[var(--border)] bg-[var(--bg-1)] px-3 py-2.5 text-xs text-[var(--muted)]">
                    Flat launch price — extra discount codes cannot be applied
                    to this account.
                  </div>
                ) : couponInfo ? (
                  <div
                    className="mt-2 flex items-center gap-2 p-3 rounded-lg border border-[var(--emerald)]/40 bg-[rgba(41,211,154,0.08)]"
                    data-testid="coupon-applied"
                  >
                    <CheckCircle2
                      size={16}
                      className="text-[var(--emerald)] shrink-0"
                    />
                    <div className="flex-1 text-sm">
                      <div className="text-[var(--text)] font-mono">
                        {form.coupon_code.toUpperCase()}
                      </div>
                      <div className="text-xs text-[var(--muted-2)]">
                        -{couponInfo.discount_percent}% · You save{" "}
                        {formatINR(couponInfo.discount_amount)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={removeCoupon}
                      className="text-xs text-[var(--muted-2)] hover:text-[var(--text)]"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <Input
                      id="coupon-input"
                      data-testid="coupon-input"
                      value={form.coupon_code}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          coupon_code: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder={
                        buying?.suggested_coupon
                          ? `e.g. ${buying.suggested_coupon}`
                          : "e.g. FIRST10"
                      }
                      className="bg-[var(--bg-1)] border-[var(--border-hi)] font-mono tracking-wider flex-1"
                    />
                    <button
                      type="button"
                      onClick={applyCoupon}
                      disabled={couponBusy}
                      className="btn-ghost rounded-full px-4 text-xs whitespace-nowrap"
                      data-testid="coupon-apply-btn"
                    >
                      {couponBusy ? "…" : "Apply"}
                    </button>
                  </div>
                )}
              </div>

              {/* REFERRAL */}
              <div>
                <Label
                  htmlFor="referral-input"
                  className="flex items-center gap-1.5"
                >
                  <Gift size={12} /> Referral Code{" "}
                  <span className="text-[var(--muted-2)] text-xs">
                    (optional)
                  </span>
                </Label>
                <Input
                  id="referral-input"
                  data-testid="referral-input"
                  value={form.referral_code}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      referral_code: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="Friend's referral code"
                  className="bg-[var(--bg-1)] border-[var(--border-hi)] mt-2 font-mono tracking-wider"
                />
              </div>

              <button
                onClick={proceedToPayment}
                disabled={loading}
                className="btn-amber rounded-full px-6 py-3 text-sm w-full inline-flex items-center justify-center gap-2"
                data-testid="checkout-continue-btn"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} /> Generating
                    QR…
                  </>
                ) : (
                  "Continue to Payment"
                )}
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div
                className="rounded-2xl overflow-hidden border border-[var(--border-hi)] bg-[var(--bg-1)] p-5 sm:p-6"
                data-testid="razorpay-qr-box"
              >
                <div className="text-center text-xs uppercase tracking-widest font-mono text-[var(--muted-2)] mb-4">
                  {qr?.razorpay_configured
                    ? "Pay instantly via Razorpay or scan UPI QR"
                    : "Scan & pay with any UPI app"}
                </div>

                {/* Primary Razorpay Gateway button when configured */}
                {qr?.razorpay_configured && (
                  <div className="mb-4">
                    <button
                      type="button"
                      disabled={rzpBusy}
                      onClick={openRazorpayGateway}
                      className="btn-amber w-full rounded-full px-6 py-3.5 text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      data-testid="pay-with-razorpay-upi"
                    >
                      {rzpBusy ? (
                        <>
                          <Loader2 className="animate-spin" size={16} />
                          Opening Razorpay Checkout…
                        </>
                      ) : (
                        <>
                          <ShieldCheck size={16} />
                          Pay Online via Razorpay (UPI / Card / NetBanking)
                        </>
                      )}
                    </button>
                  </div>
                )}

                <div className="bg-white rounded-xl p-4 w-full max-w-[17rem] sm:max-w-[20rem] mx-auto">
                  {(() => {
                    const proxySrc =
                      qr?.qr_proxy_url ||
                      (qr?.order_id
                        ? `/api/orders/razorpay/qr-image/${qr.order_id}`
                        : "");
                    const isRemoteRzpPage =
                      typeof qr?.qr_image === "string" &&
                      qr.qr_image.startsWith("https://");
                    const primarySrc =
                      qr?.qr_data_url ||
                      (isRemoteRzpPage && proxySrc ? proxySrc : qr?.qr_image) ||
                      proxySrc ||
                      "";
                    const activeQrSrc = qrImgProxyTried
                      ? proxySrc || qr?.qr_image || ""
                      : primarySrc;
                    const externalQrUrl =
                      qr?.qr_external_url ||
                      (isRemoteRzpPage ? qr.qr_image : "");

                    if (activeQrSrc && !qrImgFailed) {
                      return (
                        <img
                          src={activeQrSrc}
                          alt="UPI Payment QR Code"
                          loading="eager"
                          decoding="async"
                          fetchPriority="high"
                          onError={() => {
                            if (
                              !qrImgProxyTried &&
                              proxySrc &&
                              activeQrSrc !== proxySrc
                            ) {
                              setQrImgProxyTried(true);
                            } else {
                              setQrImgFailed(true);
                            }
                          }}
                          className="w-full max-w-[15rem] sm:max-w-[18rem] aspect-square object-contain mx-auto"
                          data-testid="razorpay-qr-img"
                        />
                      );
                    }
                    return (
                      <div className="w-full max-w-[15rem] sm:max-w-[18rem] aspect-square mx-auto grid place-items-center text-center px-5 text-slate-700">
                        {qrImgFailed ? (
                          <div className="space-y-3 text-xs">
                            <div className="font-semibold text-slate-900">
                              QR image could not be loaded
                            </div>
                            <div>
                              Use the Razorpay button above, copy the UPI ID
                              below, or retry loading the QR.
                            </div>
                            <div className="flex flex-wrap justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setQrImgFailed(false);
                                  setQrImgProxyTried(true);
                                }}
                                className="rounded-full bg-slate-900 text-white px-4 py-2 font-semibold hover:bg-slate-800 cursor-pointer"
                              >
                                Retry QR
                              </button>
                              {externalQrUrl && (
                                <a
                                  href={externalQrUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-block rounded-full border border-slate-300 text-slate-900 px-4 py-2 font-semibold hover:bg-slate-100"
                                >
                                  Open Razorpay QR
                                </a>
                              )}
                            </div>
                          </div>
                        ) : (
                          <Loader2
                            className="animate-spin text-black"
                            size={32}
                          />
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="bg-[var(--bg-2)] rounded-xl px-5 py-4 text-center mt-4">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--muted-2)] font-mono mb-1">
                    Exact Amount to Pay
                  </div>
                  <div className="font-display text-3xl text-[var(--accent)] font-mono tabular-nums">
                    {formatINR(
                      qr?.amount ??
                        (couponInfo
                          ? couponInfo.final_amount
                          : buying?.challenge_fee),
                    )}
                  </div>
                  {(() => {
                    const discountAmt = Number(
                      qr?.discount_amount ?? couponInfo?.discount_amount ?? 0,
                    );
                    const appliedCode = String(
                      qr?.coupon_code ||
                        couponInfo?.code ||
                        (discountAmt > 0 ? form.coupon_code : ""),
                    )
                      .trim()
                      .toUpperCase();
                    const baseAmt = Number(
                      qr?.base_amount ?? activeBuyingFee ?? 0,
                    );
                    if (discountAmt <= 0 || !appliedCode) return null;
                    return (
                      <div
                        className="text-[11px] text-[var(--emerald)] mt-1.5 font-mono tabular-nums"
                        data-testid="qr-coupon-breakdown"
                      >
                        {baseAmt > 0 && (
                          <span className="line-through text-[var(--muted-2)] mr-2">
                            {formatINR(baseAmt)}
                          </span>
                        )}
                        <span>
                          Coupon {appliedCode} applied · saved{" "}
                          {formatINR(discountAmt)}
                        </span>
                      </div>
                    );
                  })()}
                  {qr?.upi_id && (
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs font-mono text-[var(--muted)]">
                      <span>UPI ID:</span>
                      <span className="text-[var(--text)] select-all">
                        {qr.upi_id}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard
                            ?.writeText(qr.upi_id)
                            .catch(() => {});
                          toast.success("UPI ID copied");
                        }}
                        className="text-[var(--accent)] hover:opacity-80 inline-flex items-center gap-1 cursor-pointer"
                        aria-label="Copy UPI ID"
                      >
                        <Copy size={12} /> Copy
                      </button>
                    </div>
                  )}
                  {qr?.order_id && (
                    <div className="mt-1.5 text-[10px] font-mono text-[var(--muted-2)]">
                      Order Ref: {qr.order_id.slice(0, 8).toUpperCase()}
                    </div>
                  )}
                </div>

                {(qr?.payment_mode === "razorpay_qr" ||
                  Boolean(qr?.razorpay_order_id)) && (
                  <div
                    className="mt-4 flex items-center justify-center gap-2 text-[12px] text-[var(--muted)]"
                    data-testid="razorpay-waiting"
                  >
                    <Loader2
                      className="animate-spin text-[var(--accent)]"
                      size={14}
                    />
                    <span>Waiting for payment… confirms automatically.</span>
                  </div>
                )}

                {qr?.qr_image &&
                  (() => {
                    const payableAmount =
                      qr?.amount ??
                      (couponInfo
                        ? couponInfo.final_amount
                        : buying?.challenge_fee);
                    const upiOptions = buildUpiAppOptions({
                      upiLink: qr?.upi_link || "",
                      upiId: qr?.upi_id || "",
                      brandName: "IndiFunded",
                      amount: payableAmount,
                      note: buying?.name
                        ? `IndiFunded ${buying.name}`
                        : "IndiFunded Challenge",
                    });
                    const hasDirectUpi = upiOptions.upiUrl !== "#";
                    return (
                      <div
                        className="mt-4 space-y-3"
                        data-testid="upi-app-buttons"
                      >
                        <button
                          type="button"
                          onClick={() => setShowUpiApps((v) => !v)}
                          aria-expanded={showUpiApps}
                          className={`${
                            qr?.razorpay_configured
                              ? "btn-ghost border border-[var(--border-hi)] hover:border-[var(--accent)]"
                              : "btn-amber"
                          } w-full rounded-full px-6 py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer`}
                          data-testid="pay-with-upi"
                        >
                          <Smartphone size={16} />
                          <span>Open UPI App on Mobile</span>
                          <ChevronDown
                            size={16}
                            className={`transition-transform ${showUpiApps ? "rotate-180" : ""}`}
                          />
                        </button>

                        {showUpiApps && (
                          <div
                            className="rounded-xl border border-[var(--border-hi)] bg-[var(--bg-2)] p-3.5 space-y-3"
                            data-testid="upi-app-chooser"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[var(--text)]">
                                Select UPI app (Mobile)
                              </span>
                              <span className="font-mono font-semibold text-[var(--accent)]">
                                {formatINR(payableAmount)}
                              </span>
                            </div>

                            {hasDirectUpi && (
                              <div className="grid grid-cols-2 gap-2">
                                {upiOptions.apps.map((app) => (
                                  <a
                                    key={app.id}
                                    href={app.href}
                                    data-testid={`upi-app-${app.id}`}
                                    className="flex items-center gap-2.5 rounded-xl border border-[var(--border-hi)] bg-[var(--bg-1)] hover:border-[var(--accent)] px-3 py-2.5 transition-colors"
                                  >
                                    <span
                                      className="w-8 h-8 rounded-lg grid place-items-center text-[10px] font-bold text-white shrink-0"
                                      style={{ backgroundColor: app.color }}
                                    >
                                      {app.badge}
                                    </span>
                                    <div className="min-w-0 leading-tight">
                                      <div className="text-xs font-semibold text-[var(--text)] truncate">
                                        {app.name}
                                      </div>
                                      <div className="text-[10px] font-mono text-[var(--muted-2)]">
                                        Pay {formatINR(payableAmount)}
                                      </div>
                                    </div>
                                  </a>
                                ))}
                              </div>
                            )}

                            <div className="text-[11px] text-[var(--muted-2)] text-center leading-relaxed">
                              Direct UPI app links work on mobile phones with
                              GPay/PhonePe/Paytm installed. On desktop, scan the
                              QR above or copy the UPI ID.
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                {(qr?.payment_mode === "upi_qr" ||
                  (showUpiApps && qr?.upi_link_is_razorpay === false)) && (
                  <form
                    onSubmit={submitUtrPayment}
                    className="mt-5 pt-4 border-t border-[var(--border)] space-y-3"
                  >
                    <Label
                      htmlFor="upi-utr-input"
                      className="text-xs text-[var(--text)]"
                    >
                      Completed UPI payment? Enter your 12-digit UTR / Reference
                      Number
                    </Label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        id="upi-utr-input"
                        value={utr}
                        onChange={(e) => setUtr(e.target.value.toUpperCase())}
                        placeholder="e.g. 412345678901"
                        className="bg-[var(--bg-2)] border-[var(--border-hi)] font-mono flex-1"
                        data-testid="upi-utr-input"
                      />
                      <button
                        type="submit"
                        disabled={submittingUtr}
                        className="btn-amber rounded-full px-5 py-2.5 text-xs font-semibold whitespace-nowrap disabled:opacity-60 cursor-pointer"
                        data-testid="upi-utr-submit"
                      >
                        {submittingUtr ? "Submitting…" : "Confirm Payment"}
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-3 text-[11px] text-[var(--muted-2)] leading-relaxed flex gap-2">
                  <ShieldCheck
                    size={14}
                    className="text-[var(--emerald)] mt-0.5 shrink-0"
                  />
                  <span>
                    {qr?.payment_mode === "upi_qr"
                      ? "Scan the UPI QR above with GPay, PhonePe, or Paytm, then enter your 12-digit UTR reference to verify and activate your account."
                      : "Pay securely via Razorpay Checkout or scan the QR above. Keep this window open — your account activates automatically upon confirmation."}
                  </span>
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    clearInterval(pollRef.current);
                    setRzpBusy(false);
                    setStep(1);
                  }}
                  className="btn-ghost rounded-full px-5 py-3 text-sm flex-1 cursor-pointer"
                  data-testid="checkout-back-btn"
                >
                  Back
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="text-center py-6" data-testid="checkout-received">
              <CheckCircle2
                className="mx-auto text-[var(--emerald)]"
                size={48}
              />
              <div className="font-display text-2xl mt-5">
                {qr?.utr_submitted
                  ? "Payment submitted!"
                  : "Payment successful!"}
              </div>
              <p className="text-sm text-[var(--muted)] mt-3">
                {qr?.utr_submitted
                  ? `We received your UTR reference (${qr.utr}). Your order is under quick verification and your account will activate shortly.`
                  : buying?.product_type === PRODUCT_TYPES.INSTANT
                    ? "Your Instant Funding account is now active with immediate Funded status. Head to your dashboard or terminal to start trading."
                    : "Your payment is confirmed and your challenge account is active. Head to your dashboard or terminal to begin."}
              </p>
              <div className="card-panel p-4 text-left mt-6 font-mono text-xs">
                <div>
                  <span className="text-[var(--muted-2)]">Plan:</span>{" "}
                  {buying?.name}
                </div>
                <div>
                  <span className="text-[var(--muted-2)]">Amount:</span>{" "}
                  {formatINR(qr?.amount ?? buying?.challenge_fee)}
                </div>
                {qr?.utr && (
                  <div>
                    <span className="text-[var(--muted-2)]">UTR:</span> {qr.utr}
                  </div>
                )}
                <div>
                  <span className="text-[var(--muted-2)]">Status:</span>{" "}
                  {qr?.utr_submitted ? "Pending Verification" : "Paid"}
                </div>
              </div>
              <div className="flex items-center justify-center gap-3 mt-6">
                <Link
                  to="/app/accounts"
                  onClick={() => setBuying(null)}
                  className="btn-amber rounded-full px-6 py-3 text-sm"
                >
                  Open My Accounts
                </Link>
                <button
                  onClick={() => setBuying(null)}
                  className="btn-ghost rounded-full px-5 py-3 text-sm"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
