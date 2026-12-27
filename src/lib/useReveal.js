import { useEffect, useRef } from "react";

function isReactHydratedElement(el) {
  if (!(el instanceof Element)) return false;
  const keys = Object.keys(el);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k.startsWith("__reactFiber$") || k.startsWith("__reactProps$")) {
      return true;
    }
  }
  return false;
}

/** Keeps all [data-reveal] sections immediately visible with zero reload delay, scroll hang, or hydration mismatch. */
export function useReveal(deps = []) {
  const ref = useRef(null);
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const rootEl = document.documentElement;
    if (!rootEl.classList.contains("reveal-ready")) return undefined;
    rootEl.classList.remove("reveal-ready");
    const timer = setTimeout(() => {
      const root = ref.current || document;
      root.querySelectorAll?.("[data-reveal], [data-stagger]").forEach((el) => {
        if (isReactHydratedElement(el)) {
          el.classList.add("is-visible");
        }
      });
    }, 0);
    return () => clearTimeout(timer);
  }, deps);
  return ref;
}

/** Build a UPI deep-link. On mobile, window.location = link opens UPI apps. */
export function buildUpiLink({ pa, pn, am, tn, cu = "INR" }) {
  const params = new URLSearchParams();
  params.set("pa", pa);
  params.set("pn", pn);
  params.set("am", Number(am).toFixed(2));
  params.set("cu", cu);
  if (tn) params.set("tn", tn);
  return `upi://pay?${params.toString()}`;
}

/**
 * Builds direct deep-links for popular Indian UPI apps (GPay, PhonePe, Paytm, BHIM/Any UPI)
 * preserving all Razorpay/merchant UPI query parameters and guaranteeing the payable amount (`am`).
 */
export function buildUpiAppOptions({
  upiLink = "",
  upiId = "",
  brandName = "IndiFunded",
  amount = 0,
  note = "",
}) {
  let params = new URLSearchParams();
  const raw = String(upiLink || "").trim();
  if (raw.toLowerCase().startsWith("upi://")) {
    const qIdx = raw.indexOf("?");
    if (qIdx !== -1) {
      params = new URLSearchParams(raw.slice(qIdx + 1));
    }
  }
  if (!params.get("pa") && upiId) {
    params.set("pa", String(upiId).trim());
  }
  if (!params.get("pn") && brandName) {
    params.set("pn", String(brandName).trim());
  }
  const numericAmount = Number(amount);
  if (
    Number.isFinite(numericAmount) &&
    numericAmount > 0 &&
    (!params.get("am") || Number(params.get("am")) <= 0)
  ) {
    params.set("am", numericAmount.toFixed(2));
  }
  if (!params.get("cu")) {
    params.set("cu", "INR");
  }
  if (!params.get("tn") && note) {
    params.set("tn", String(note).trim());
  }

  const queryString = params.toString();
  const hasPayee = Boolean(params.get("pa"));
  const mk = (scheme) => (hasPayee ? `${scheme}?${queryString}` : "#");

  return {
    queryString,
    upiUrl: mk("upi://pay"),
    apps: [
      {
        id: "gpay",
        name: "Google Pay",
        badge: "GPay",
        color: "#4285F4",
        href: mk("tez://upi/pay"),
      },
      {
        id: "phonepe",
        name: "PhonePe",
        badge: "Pe",
        color: "#5f259f",
        href: mk("phonepe://pay"),
      },
      {
        id: "paytm",
        name: "Paytm",
        badge: "Paytm",
        color: "#00baf2",
        href: mk("paytmmp://pay"),
      },
      {
        id: "bhim",
        name: "BHIM / Any UPI",
        badge: "UPI",
        color: "#f59e0b",
        href: mk("upi://pay"),
      },
    ],
  };
}

export function isMobile() {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}
