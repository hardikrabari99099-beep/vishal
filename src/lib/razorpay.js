// Utility to load Razorpay Standard Checkout SDK and open a UPI-prioritized modal
// while keeping Card, NetBanking, and Wallet methods available across desktop & mobile.

let rzpLoading = null;

export function loadRazorpay() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Payment checkout requires a browser"));
  }
  if (window.Razorpay) return Promise.resolve();
  if (rzpLoading) return rzpLoading;

  rzpLoading = new Promise((resolve, reject) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      if (window.Razorpay) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => {
          rzpLoading = null;
          reject(new Error("Failed to load Razorpay SDK. Please try again."));
        },
        { once: true },
      );
      return;
    }

    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => {
      if (window.Razorpay) {
        resolve();
      } else {
        rzpLoading = null;
        reject(
          new Error("Razorpay SDK loaded but checkout could not initialize."),
        );
      }
    };
    s.onerror = () => {
      rzpLoading = null;
      s.remove();
      reject(
        new Error(
          "Failed to load Razorpay SDK. Check your connection and retry.",
        ),
      );
    };
    document.body.appendChild(s);
  });

  return rzpLoading;
}

/**
 * Open Razorpay Standard Checkout with UPI prioritized first and Cards / NetBanking / Wallets enabled.
 * @param {object} co   – checkout order returned by backend
 *   {razorpay_order_id, key_id, amount_paise, customer:{name,email,phone}, description}
 * @param {Function} onSuccess – called with Razorpay payment response for server-side verification
 * @param {Function} onDismiss – called if user closes the modal without paying
 * @param {Function} onFailure – called with a readable error message if payment fails
 */
export async function openUpiCheckout(co, onSuccess, onDismiss, onFailure) {
  if (!co?.key_id || !co?.razorpay_order_id) {
    throw new Error("Payment order details are incomplete. Please retry.");
  }
  await loadRazorpay();
  const options = {
    key: co.key_id,
    order_id: co.razorpay_order_id,
    amount: co.amount_paise,
    currency: "INR",
    name: "IndiFunded",
    description: co.description || "IndiFunded Challenge",
    prefill: {
      name: co.customer?.name || "",
      email: co.customer?.email || "",
      contact: co.customer?.phone || "",
    },
    config: {
      display: {
        blocks: {
          upi_block: {
            name: "Pay Instantly via UPI",
            instruments: [{ method: "upi" }],
          },
          other_methods: {
            name: "Cards, NetBanking & Wallets",
            instruments: [
              { method: "card" },
              { method: "netbanking" },
              { method: "wallet" },
            ],
          },
        },
        sequence: ["block.upi_block", "block.other_methods"],
        preferences: {
          show_default_blocks: true,
        },
      },
    },
    retry: {
      enabled: true,
      max_count: 3,
    },
    theme: { color: "#1a7a4a" },
    modal: {
      escape: true,
      confirm_close: true,
      ondismiss: () => {
        if (onDismiss) onDismiss();
      },
    },
    handler: async (resp) => {
      if (onSuccess) await onSuccess(resp);
    },
  };

  const rzp = new window.Razorpay(options);
  rzp.on("payment.failed", (resp) => {
    const reason =
      resp?.error?.description ||
      resp?.error?.reason ||
      "Payment could not be completed. Please try again.";
    console.error("Razorpay payment failed", resp?.error);
    if (onFailure) onFailure(reason);
  });
  rzp.open();
}
