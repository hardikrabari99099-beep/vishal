// Browser-safe structured content for IndiFunded's legal policy pages and trading guides.
// All company/contact fields are injected dynamically from site settings so no third-party
// entity details or hardcoded credentials ever appear.

export interface PolicyContact {
  brandName?: string;
  companyName?: string;
  email?: string;
  phone?: string;
  address?: string;
  gst?: string;
  cin?: string;
}

export interface PolicySection {
  id: string;
  num: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  note?: string;
}

export interface PolicyDocument {
  kind: "terms" | "privacy" | "refund" | "shipping" | "risk";
  chip: string;
  title: string;
  subtitle: string;
  lastUpdated: string;
  path: string;
  seoTitle: string;
  seoDescription: string;
  inShort: string[];
  sections: PolicySection[];
}

export const POLICY_LINKS = [
  { kind: "terms", label: "Terms & Conditions", to: "/terms" },
  { kind: "privacy", label: "Privacy Policy", to: "/privacy" },
  { kind: "refund", label: "Refund Policy", to: "/refund-policy" },
  { kind: "shipping", label: "Shipping & Delivery", to: "/shipping-policy" },
  { kind: "risk", label: "Risk Disclosure", to: "/risk-disclosure" },
] as const;

function normalizeContact(raw: PolicyContact = {}) {
  const brand = (raw.brandName || "IndiFunded").trim() || "IndiFunded";
  const company =
    (raw.companyName || "BRVS Education Pvt Ltd").trim() ||
    "BRVS Education Pvt Ltd";
  const email =
    (raw.email || "support@indifunded.com").trim() || "support@indifunded.com";
  const phone = (raw.phone || "+91 78019 20564").trim() || "+91 78019 20564";
  const address =
    (
      raw.address || "Unique Square, Causeway, Katargam, Surat, Gujarat, India"
    ).trim() || "Unique Square, Causeway, Katargam, Surat, Gujarat, India";
  const gst = raw.gst && !/to be added/i.test(raw.gst) ? raw.gst.trim() : "";
  const cin = raw.cin && !/to be added/i.test(raw.cin) ? raw.cin.trim() : "";
  return { brand, company, email, phone, address, gst, cin };
}

export function getPolicyDocument(
  kind: PolicyDocument["kind"],
  rawContact?: PolicyContact,
): PolicyDocument {
  const c = normalizeContact(rawContact);
  const regLine = [c.cin ? `CIN: ${c.cin}` : "", c.gst ? `GSTIN: ${c.gst}` : ""]
    .filter(Boolean)
    .join(" · ");

  if (kind === "terms") {
    return {
      kind: "terms",
      chip: "Policies",
      title: "Terms & Conditions",
      subtitle: `The agreement that governs your use of ${c.brand}'s trading education and skill evaluation services.`,
      lastUpdated: "26 September 2026",
      path: "/terms",
      seoTitle: `Terms and Conditions | ${c.brand}`,
      seoDescription: `Review the complete terms and conditions governing ${c.brand} trading evaluation challenges, rules, refunds, KYC, and performance rewards.`,
      inShort: [
        `${c.brand} provides trading education and skill evaluation on a simulated environment. No real money is traded on evaluation accounts.`,
        "The programme fee pays for a service. It is not a deposit or an investment, and it is never traded.",
        "Full refund within 7 days of purchase if no trade has been placed. After the first trade, the fee is not refundable.",
        "Performance rewards are paid only to traders who meet published conditions and complete KYC. They are not guaranteed.",
        `We are not a broker or adviser, are not registered with SEBI, and do not give investment advice.`,
        `"Funded account", "payout", and "profit split" on our website describe programme stages, performance rewards, and reward shares under the applicable plan terms.`,
      ],
      sections: [
        {
          id: "who-you-are-contracting-with",
          num: "1",
          title: "Who you are contracting with",
          paragraphs: [
            `${c.brand} is the brand and trading name of ${c.company}, a company incorporated in India${regLine ? ` (${regLine})` : ""}, with its registered office at ${c.address}.`,
            `Wherever these Terms say "${c.brand}", "we", "us", or "our", they mean ${c.company}. Any contract entered into on indifunded.com or the trader dashboard is with ${c.company}.`,
          ],
          note: `Legal name: ${c.company}${regLine ? ` · ${regLine}` : ""} · Support: ${c.email} · ${c.phone}`,
        },
        {
          id: "acceptance",
          num: "2",
          title: "Acceptance of these Terms",
          paragraphs: [
            `By accessing our website, creating an account, or purchasing any Programme, you agree to be bound by these Terms together with our Privacy Policy, Refund & Cancellation Policy, Shipping & Delivery Policy, Risk Disclosure, and published Programme Rules.`,
            "If you do not agree to any part of these Terms, please do not register for or use our Services.",
          ],
        },
        {
          id: "definitions",
          num: "3",
          title: "Definitions",
          paragraphs: [
            "For clarity, the following terms carry these meanings throughout our policies:",
          ],
          bullets: [
            "Programme: Any evaluation or funding track offered on the website, including Instant Funding, 1-Step, 2-Step, or Classic Challenges.",
            "Account: The trading account issued in your dashboard for a purchased Programme.",
            "Virtual balance: The simulated balance assigned to an Account. It is not real cash deposited by you.",
            "Evaluation / Challenge: The skill-assessment stage before reaching the Reward stage.",
            "Reward stage / Funded account: The stage where eligible traders may earn Performance rewards subject to published rules and KYC.",
            "Performance reward / Payout: Money paid to qualifying traders who satisfy programme conditions and compliance checks.",
            "Profit split: Your published share of eligible performance rewards (for example, 70% on Classic, or 80% bi-weekly / 90% monthly on Track 02 programmes).",
            "Programme fee / Challenge fee: The one-time INR fee paid for access to the evaluation/education service (no recurring subscription).",
          ],
        },
        {
          id: "eligibility",
          num: "4",
          title: "Eligibility and your account",
          paragraphs: [
            "To purchase a Programme or receive a Performance reward, you must be at least 18 years old, legally able to contract under Indian law, and provide accurate, complete registration details.",
            "Each individual may maintain only one user profile in their own legal name. Before any Performance reward is disbursed, you must complete KYC verification using your own bank account or UPI ID.",
          ],
        },
        {
          id: "what-services-are",
          num: "5",
          title: "What the Services are, and are not",
          paragraphs: [
            `${c.brand} provides structured trading education, analytics, and skill evaluation using simulated market environments (education and training classification, SAC 999294 where applicable).`,
            "No real money from your programme fee is deposited into a brokerage account or sent to any exchange during evaluation. We are not a stockbroker, portfolio manager, or investment adviser, are not registered with SEBI, and never provide stock tips, calls, signals, or investment advice.",
          ],
        },
        {
          id: "fees-taxes-payment",
          num: "6",
          title: "Programme fees, taxes and payment",
          paragraphs: [
            "All programme fees are priced in Indian Rupees (INR). Where stated, 18% GST is included in the displayed fee and a GST tax invoice is emailed after payment confirmation.",
            "Payments are processed through third-party payment gateways and UPI rails. We never store your full card number, CVV, UPI PIN, or net-banking password.",
            "Promotional or launch prices (such as ₹999 Starter offers) may be withdrawn or updated at any time without prior notice and cannot be combined with extra discount codes.",
          ],
        },
        {
          id: "delivery",
          num: "7",
          title: "Delivery of the Services",
          paragraphs: [
            "Our Services are delivered 100% digitally — there is no physical shipping and no shipping charge. Account access is normally delivered within minutes of confirmed payment and always within 24 hours.",
            "If your Account is not delivered within 24 hours of confirmed payment, contact our support team and we will either restore access or issue a full refund, even outside the standard 7-day window.",
          ],
        },
        {
          id: "cancellation-and-refunds",
          num: "8",
          title: "Cancellation and refunds",
          paragraphs: [
            "You may request a full refund within 7 calendar days of purchase provided ZERO trades have been placed on the Account. Opening the simulator, checking charts, or reading rules does not count as placing a trade.",
            "Once your first trade is placed, the programme fee is non-refundable under standard cancellation terms. For qualifying purchases made on or after 14 September 2026, your net programme fee paid (including GST, after discounts/points) is eligible to be refunded with your 3rd approved Performance reward.",
          ],
          note: "See our full Refund & Cancellation Policy for eligibility, exceptions, and timelines.",
        },
        {
          id: "programme-rules",
          num: "9",
          title: "Programme rules",
          paragraphs: [
            "Every Programme carries published objectives and risk limits including profit targets, daily loss limits, overall or trailing drawdown limits, minimum trading days, and permitted instruments.",
            "A 30-calendar-day inactivity rule applies to open evaluation/simulator accounts (reminder emails are sent around day 21 and day 27). On the index-options simulator, realistic discount-broker charges apply to the virtual balance: ₹20 per executed order plus STT, exchange transaction charges, SEBI turnover fee, stamp duty, and GST.",
          ],
        },
        {
          id: "performance-rewards",
          num: "10",
          title: "Performance rewards",
          paragraphs: [
            "Performance rewards are reviewed at the close of each eligible cycle (or on-request for applicable Classic funded plans) after checking rule compliance, minimum trading days, and KYC verification.",
            "You remain solely responsible for reporting and paying taxes applicable to any payouts received; TDS is deducted where required by Indian tax law. Rewards obtained through system error, duplicate credit, or rule breach may be adjusted or reversed.",
          ],
        },
        {
          id: "prohibited-conduct",
          num: "11",
          title: "Prohibited conduct",
          paragraphs: [
            "The following practices are strictly prohibited and may result in immediate disqualification without refund or payout:",
          ],
          bullets: [
            "Exploiting price-feed delays, latency, data glitches, or platform bugs.",
            "Coordinated, group, or copy trading across multiple accounts or users.",
            "Account sharing, third-party management, or hedging opposite positions across accounts.",
            "Unapproved bots, scripts, high-frequency scraping, or automated execution exploits.",
            "Abusive trading around restricted event/news windows or liquidity anomalies.",
            "Creating multiple profiles, submitting false KYC documents, or chargeback abuse.",
            "Reverse engineering, scraping, or misrepresenting simulated evaluation results as live brokerage returns.",
          ],
        },
        {
          id: "ip-education",
          num: "12",
          title: "Educational content and intellectual property",
          paragraphs: [
            `All website content, guides, analytics tools, branding, logos, and platform software belong to ${c.company} or its licensors. You receive a limited, non-transferable license for personal, non-commercial use while holding an active account.`,
          ],
        },
        {
          id: "disclaimers-liability",
          num: "13",
          title: "Disclaimers and limitation of liability",
          paragraphs: [
            `Services are provided on an "as is" and "as available" basis without warranties of uninterrupted availability or future profitability. To the extent permitted by law, ${c.company}'s total liability for any claim is limited to the programme fee you paid for the affected order.`,
            "Nothing in these Terms limits your statutory rights as a consumer under the Consumer Protection Act, 2019.",
          ],
        },
        {
          id: "suspension-termination",
          num: "14",
          title: "Suspension and termination",
          paragraphs: [
            "We may suspend or terminate access if you breach these Terms, engage in prohibited conduct, fail KYC, or raise an unfounded payment chargeback. If we discontinue a Programme before your first trade is placed, you will receive a full refund.",
          ],
        },
        {
          id: "force-majeure",
          num: "15",
          title: "Events outside our control",
          paragraphs: [
            "We are not responsible for delays or interruptions caused by events beyond our reasonable control, including exchange or market-data outages, payment gateway or banking downtime, internet disruptions, government directives, or natural disasters.",
          ],
        },
        {
          id: "grievances-governing-law",
          num: "16",
          title: "Grievances, governing law and disputes",
          paragraphs: [
            "These Terms are governed by the laws of India. Courts in India with competent jurisdiction over our registered office will have jurisdiction over any disputes, subject to applicable consumer protection law.",
            `If you have a grievance or complaint, write to ${c.email} or call/WhatsApp ${c.phone}. We acknowledge complaints within 48 hours and aim to resolve them within 30 days.`,
          ],
        },
        {
          id: "changes-to-terms",
          num: "17",
          title: "Changes to these Terms",
          paragraphs: [
            "We may update these Terms from time to time to reflect regulatory updates, product improvements, or operational changes. The revised date at the top of this page indicates the latest version. Continued use of our Services after changes take effect constitutes acceptance.",
          ],
        },
      ],
    };
  }

  if (kind === "privacy") {
    return {
      kind: "privacy",
      chip: "Policies",
      title: "Privacy Policy",
      subtitle: `How ${c.brand} (${c.company}) collects, uses, protects, and manages your personal data in line with India's Digital Personal Data Protection Act, 2023.`,
      lastUpdated: "26 September 2026",
      path: "/privacy",
      seoTitle: `Privacy Policy | ${c.brand}`,
      seoDescription: `Learn how ${c.brand} and ${c.company} collect, protect, and manage your personal data, KYC verification records, and DPDP Act 2023 privacy rights.`,
      inShort: [
        "We collect only the information needed to deliver your account, verify payments/KYC, prevent abuse, and process payouts.",
        "We NEVER store your full debit/credit card numbers, CVV, UPI PIN, or net-banking passwords.",
        "We never sell your personal data to third-party advertisers or data brokers.",
        "Under India's DPDP Act, 2023, you can access, correct, erase your data, withdraw consent, or raise a grievance anytime.",
        "Our Services are strictly for adults aged 18+. We do not knowingly collect children's data.",
      ],
      sections: [
        {
          id: "who-we-are",
          num: "1",
          title: "Data fiduciary & contact details",
          paragraphs: [
            `${c.brand} is operated by ${c.company} (${c.address}). We act as the data fiduciary responsible for personal data collected through indifunded.com and our trader dashboard.`,
          ],
        },
        {
          id: "data-we-collect",
          num: "2",
          title: "Information we collect",
          paragraphs: [
            "Depending on how you use our platform, we may collect the following categories of personal data:",
          ],
          bullets: [
            "Identity & contact details: full name, email address, phone/WhatsApp number, and city/state.",
            "Orders & billing: plan selected, order IDs, payment status, UTR/gateway reference IDs, GST invoice records, and coupon/referral tags.",
            "KYC & payout verification: PAN, identity proof, bank account/IFSC, or UPI ID submitted when requesting payouts.",
            "Simulated trading & dashboard activity: order logs, positions, risk metrics, evaluation progress, and support transcripts.",
            "Technical & usage data: IP address, browser/device type, timestamps, and essential session/preference cookies.",
          ],
          note: "Payment credentials such as full card numbers, CVVs, UPI PINs, and net-banking passwords are processed strictly by regulated payment gateways and are NEVER stored by us.",
        },
        {
          id: "how-we-use-data",
          num: "3",
          title: "How we use your data",
          paragraphs: [
            "We process personal data to deliver purchased accounts, generate GST tax invoices, verify payments and payouts, enforce trading/anti-fraud rules, answer support inquiries, send essential account alerts (such as inactivity reminders), and comply with Indian tax and legal obligations.",
          ],
        },
        {
          id: "dpdp-legal-basis",
          num: "4",
          title: "Legal basis under DPDP Act, 2023",
          paragraphs: [
            "We process personal data on the basis of your informed consent (such as account sign-up, KYC submission, or support messages) and legitimate uses permitted under India's Digital Personal Data Protection Act, 2023 — including fulfilling services you request, legal/tax compliance, and preventing fraud.",
          ],
        },
        {
          id: "sharing-and-third-parties",
          num: "5",
          title: "Sharing with service providers",
          paragraphs: [
            "We never sell your personal data. We share necessary data only with trusted infrastructure partners bound by confidentiality obligations — including cloud hosting/database providers, payment gateways (such as Razorpay/UPI), email delivery services, KYC verification tools, and law enforcement or regulators where legally required.",
          ],
        },
        {
          id: "your-rights",
          num: "6",
          title: "Your privacy rights",
          paragraphs: [
            "Subject to applicable Indian law, you have the right to:",
          ],
          bullets: [
            "Request access to a summary of the personal data we hold about you.",
            "Request correction or updating of inaccurate or incomplete personal details.",
            "Request erasure of personal data once no longer needed for active accounts, legal, or tax compliance.",
            "Withdraw consent for optional communications or consent-based processing.",
            "Nominate another individual to exercise your privacy rights in the event of death or incapacity.",
            "Raise a grievance with us — and escalate to the Data Protection Board of India if your grievance remains unresolved.",
          ],
        },
        {
          id: "retention",
          num: "7",
          title: "Data retention",
          paragraphs: [
            "We retain account, billing, GST invoice, KYC, and payout verification records only for as long as necessary to provide Services, resolve disputes, prevent fraud/duplicate trials, and comply with Indian statutory retention requirements (such as tax laws).",
          ],
        },
        {
          id: "security",
          num: "8",
          title: "Security safeguards & breach notification",
          paragraphs: [
            "We apply industry-standard safeguards including encrypted HTTPS transport, server-side secret management, role-based admin access controls, and strict access logging. In the unlikely event of a personal data breach affecting you, we will notify you and the relevant authority as required by applicable law.",
          ],
        },
        {
          id: "children",
          num: "9",
          title: "Children's privacy (18+ only)",
          paragraphs: [
            `${c.brand} is strictly intended for individuals aged 18 years or older. We do not knowingly collect personal data from minors. If we discover that a minor has submitted data, we will promptly delete it.`,
          ],
        },
        {
          id: "cookies",
          num: "10",
          title: "Cookies & browser storage",
          paragraphs: [
            "We use essential cookies and local storage to keep you signed in, remember chat sessions and theme/UI preferences, and protect security. You can clear or block cookies in your browser settings, though some dashboard features may not function without them.",
          ],
        },
        {
          id: "privacy-grievances",
          num: "11",
          title: "Contact & privacy grievances",
          paragraphs: [
            `To exercise your privacy rights or report a concern, contact our Grievance Officer at ${c.email} or call/WhatsApp ${c.phone}. We acknowledge privacy requests within 48 hours and aim to resolve them within 30 days.`,
          ],
        },
      ],
    };
  }

  if (kind === "refund") {
    return {
      kind: "refund",
      chip: "Policies",
      title: "Refund & Cancellation Policy",
      subtitle: `Clear rules covering ${c.brand}'s 7-day no-trade refund window, payment errors, and 3rd Performance reward fee-back eligibility.`,
      lastUpdated: "26 September 2026",
      path: "/refund-policy",
      seoTitle: `Refund & Cancellation Policy | ${c.brand}`,
      seoDescription: `Read ${c.brand}'s refund policy: full refund within 7 days if no trade is placed, duplicate payment refunds, 3rd payout fee back, and timelines.`,
      inShort: [
        "Full refund within 7 calendar days of purchase if ZERO trades have been placed.",
        "Opening the simulator, viewing charts, or reading rules does NOT count as a trade.",
        "After the first trade is placed, the programme fee is non-refundable.",
        "Fee back with your 3rd Performance reward applies to qualifying purchases on or after 14 September 2026 (within 3 business days).",
        "Approved refunds return to the original payment method in 5–7 business days.",
      ],
      sections: [
        {
          id: "standard-7-day-refund",
          num: "1",
          title: "7-day no-trade full refund",
          paragraphs: [
            "If you change your mind after purchasing a Programme, you may request a 100% refund within 7 calendar days of purchase — provided ZERO trades have been placed on the issued Account.",
            "Simply logging into your dashboard, opening the simulator, exploring charts, or reading programme rules does NOT count as placing a trade.",
          ],
        },
        {
          id: "other-full-refund-cases",
          num: "2",
          title: "Other cases eligible for a full refund",
          paragraphs: [
            "We also issue a full refund (even outside the 7-day window where applicable) in the following situations:",
          ],
          bullets: [
            "Account access was not delivered within 24 hours of confirmed payment.",
            "You were charged twice (duplicate transaction) or charged an incorrect amount due to a technical error.",
            "Payment was deducted from your bank/UPI without an order being created or fulfilled.",
            `${c.brand} discontinues the purchased Programme before you place your first trade.`,
          ],
        },
        {
          id: "fee-back-3rd-payout",
          num: "3",
          title: "Fee back with your 3rd Performance reward",
          paragraphs: [
            "For qualifying purchases made on or after 14 September 2026, you receive your net programme fee back (including GST, after any applied discount codes or points) alongside your 3rd approved Performance reward.",
            "This fee refund applies once per purchased account (including eligible launch packs such as the ₹999 Starter pack) and is sent within 3 business days to your verified reward UPI/bank account.",
          ],
          note: "Fee-back is not payable if a prior reward was reversed or if the account was terminated for prohibited conduct or rule breach.",
        },
        {
          id: "non-refundable-cases",
          num: "4",
          title: "When a fee is non-refundable",
          paragraphs: ["Refunds are not available in the following cases:"],
          bullets: [
            "At least one trade has been executed on the Account (evaluation/service delivery has begun).",
            "More than 7 calendar days have passed since purchase (except non-delivery/duplicate errors listed in Section 2).",
            "The Account failed a drawdown/loss rule or was closed for prohibited conduct.",
            "The Account expired due to 30 calendar days of inactivity.",
          ],
        },
        {
          id: "how-to-request",
          num: "5",
          title: "How to request a refund or cancellation",
          paragraphs: [
            `Email ${c.email} or use our Contact / Support Chat widget with your registered email address, order ID, payment UTR/reference number, and reason for the request. Please do not place any trades on the account while your refund request is being reviewed.`,
          ],
        },
        {
          id: "refund-timelines",
          num: "6",
          title: "Acknowledgement, review & payout timelines",
          paragraphs: [
            "Every refund request follows these published response timelines:",
          ],
          bullets: [
            "Acknowledgement: within 48 hours of receiving your request.",
            "Verification & decision: within 3 business days.",
            "Bank / original payment method credit: 5–7 business days after approval (depending on your bank/UPI provider).",
          ],
        },
        {
          id: "chargebacks",
          num: "7",
          title: "Payment disputes & chargebacks",
          paragraphs: [
            `If you notice any issue with a payment, please contact ${c.email} first — most billing issues are resolved much faster directly. Filing an unjustified chargeback after using an account may result in temporary or permanent suspension while the dispute is investigated.`,
          ],
        },
        {
          id: "modifications",
          num: "8",
          title: "Changes to this policy",
          paragraphs: [
            "We may update this Refund & Cancellation Policy when launching new programmes or complying with legal updates. Changes do not retroactively remove refund rights already earned on an earlier completed purchase.",
          ],
        },
        {
          id: "refund-contact",
          num: "9",
          title: "Support & billing contact",
          paragraphs: [
            `For refund, invoice, or billing support, contact ${c.company} at ${c.email} or call/WhatsApp ${c.phone}.`,
          ],
        },
      ],
    };
  }

  if (kind === "shipping") {
    return {
      kind: "shipping",
      chip: "Policies",
      title: "Shipping & Delivery Policy",
      subtitle: `${c.brand} delivers 100% digital evaluation accounts and learning tools — no physical parcels and zero shipping charges.`,
      lastUpdated: "26 September 2026",
      path: "/shipping-policy",
      seoTitle: `Shipping & Delivery Policy | ${c.brand}`,
      seoDescription: `${c.brand} provides instant digital delivery of trading evaluation accounts, dashboard access, and GST invoices with no physical shipping charges.`,
      inShort: [
        "100% digital service — there is NO physical shipping and NO shipping fee.",
        "Access is usually delivered within minutes of confirmed payment and always within 24 hours.",
        "If not delivered within 24 hours, you get priority activation or a full refund even after 7 days.",
        "Accounts remain active until a rule breach, 30 calendar days of inactivity, or closure.",
      ],
      sections: [
        {
          id: "digital-only",
          num: "1",
          title: "Digital service only (no physical shipping)",
          paragraphs: [
            `All products and services sold by ${c.brand} (${c.company}) are strictly digital. Nothing is shipped by courier or post, and no shipping or handling charges ever apply.`,
          ],
        },
        {
          id: "what-is-delivered",
          num: "2",
          title: "What you receive after purchase",
          paragraphs: [
            "Upon successful payment verification, the following digital items are delivered to your account and registered email:",
          ],
          bullets: [
            "Your trading evaluation or funding Account inside the trader dashboard.",
            "Access to the trading simulator / terminal and performance metrics.",
            "Order confirmation email with your plan summary.",
            "GST tax invoice (where applicable) sent to your registered email.",
            "Performance analytics, learning guides, and live chat/email support access.",
          ],
        },
        {
          id: "delivery-speed",
          num: "3",
          title: "Delivery timeline",
          paragraphs: [
            "Online payments verified automatically via gateway/webhook normally trigger account access within minutes. Manual UPI UTR submissions are reviewed promptly — and in all cases, digital delivery is completed within 24 hours of confirmed payment.",
          ],
        },
        {
          id: "non-delivery",
          num: "4",
          title: "If you do not receive access within 24 hours",
          paragraphs: [
            `First check your spam/promotions folder and log in to your dashboard with the email used at checkout. If your Account is still missing after 24 hours from confirmed payment, contact ${c.email} or ${c.phone} with your payment UTR/reference. We will immediately fix delivery or issue a full refund — even outside the standard 7-day window.`,
          ],
        },
        {
          id: "account-activity",
          num: "5",
          title: "How long your account stays active",
          paragraphs: [
            "Your evaluation account remains active with no fixed pass deadline (for no-time-limit programmes) until one of the following occurs: a rule breach, 30 calendar days of inactivity, or account closure.",
            "For inactivity tracking, warning emails are sent around day 21 and day 27 before closure on day 30. Open positions are never closed solely due to inactivity warnings.",
          ],
        },
      ],
    };
  }

  return {
    kind: "risk",
    chip: "Legal",
    title: "Risk Disclosure",
    subtitle: `Important disclosures about financial market risk, simulated evaluation accounts, and trader responsibility at ${c.brand}.`,
    lastUpdated: "26 September 2026",
    path: "/risk-disclosure",
    seoTitle: `Risk Disclosure | ${c.brand}`,
    seoDescription: `Read the ${c.brand} trading risk disclosure outlining options & derivatives risk, simulated evaluation boundaries, and trader responsibility.`,
    inShort: [
      "Trading NIFTY, BANK NIFTY, and financial derivatives carries substantial risk of loss and is not suitable for every individual.",
      "Evaluation accounts hold simulated/virtual capital for educational assessment — past performance does not guarantee future results.",
      `${c.brand} is not a stockbroker, is not SEBI-registered, and never provides investment advice, tips, or signals.`,
      "Programme fees pay for an educational evaluation service and should never be borrowed or risked beyond what you can comfortably afford.",
    ],
    sections: [
      {
        id: "market-risk",
        num: "1",
        title: "Market & options trading risk",
        paragraphs: [
          "Trading equity indices, options, and derivatives (such as NIFTY, BANK NIFTY, and FIN NIFTY options) involves high volatility, leverage, overnight gap risk, theta decay, and execution slippage. Rapid price movements can cause significant losses in short periods.",
        ],
      },
      {
        id: "simulated-capital",
        num: "2",
        title: "Simulated evaluation environment",
        paragraphs: [
          `Evaluation accounts on ${c.brand} operate on simulated capital and realistic simulated charges (₹20 per executed order plus statutory charges). Simulated results have inherent limitations — including absence of live market depth impact and psychological pressure differences — and do not guarantee similar live outcomes.`,
        ],
      },
      {
        id: "no-advice",
        num: "3",
        title: "No investment advice or SEBI registration",
        paragraphs: [
          `${c.brand} (${c.company}) is not a stockbroker, portfolio manager, or registered investment adviser, and is not registered with SEBI. All platform tools, analytics, guides, and support answers are strictly educational and informational.`,
        ],
      },
      {
        id: "trader-responsibility",
        num: "4",
        title: "Your responsibility",
        paragraphs: [
          "You are solely responsible for your trading decisions, risk sizing, tax reporting, and compliance with applicable laws. Never borrow money or risk essential savings to purchase evaluation programmes or trade markets.",
        ],
      },
    ],
  };
}

export interface GuideArticle {
  id: string;
  eyebrow: string;
  title: string;
  summary: string;
  points: string[];
  formulaLabel?: string;
  formula?: string;
  exampleTitle?: string;
  exampleRows?: Array<{ label: string; value: string }>;
  checklist?: string[];
  note?: string;
}

export const TRADING_GUIDES: GuideArticle[] = [
  {
    id: "prop-firm-vs-own-money",
    eyebrow: "Guide 01 · Basics",
    title: "What Is a Prop Firm & Trading vs. Your Own Money",
    summary:
      "A proprietary trading / skill-evaluation platform lets disciplined traders test their strategy under structured risk rules for a fixed one-time programme fee instead of exposing personal savings to large market losses.",
    points: [
      "Your downside is capped at the one-time programme fee — you never owe extra money if an evaluation account breaches its loss limit.",
      "Clear daily and overall drawdown limits force professional risk habits that many retail traders skip when trading their own brokerage account.",
      "Evaluation stages run on simulated capital; qualifying traders who follow all rules and complete KYC can earn INR performance rewards to UPI or bank.",
      "Compare tracks honestly: Instant Funding skips the evaluation phase with tighter trailing drawdown (3% daily / 5% trailing), while 1-Step and 2-Step give wider targets with no pass deadline.",
    ],
  },
  {
    id: "how-to-pass-a-challenge",
    eyebrow: "Guide 02 · Execution",
    title: "How to Pass an Evaluation Challenge Consistently",
    summary:
      "Most traders fail challenges not because their strategy is bad, but because they risk too much per trade or ignore option premium decay and round-trip charges.",
    formulaLabel: "Max Risk Per Trade Formula",
    formula:
      "Max Risk per Trade = Max Overall Drawdown ÷ Losing Streak You Want to Survive",
    points: [
      "Use a tighter personal daily stop — roughly 60% of the firm's published daily loss limit — so sudden volatility or slippage never triggers a hard breach.",
      "Size positions strictly on option premium risk (entry − stop-loss), never on underlying NIFTY or BANK NIFTY index points.",
      "Respect theta (time decay) on expiry days and remember MIS intraday auto-square-off timing vs. NRML overnight gap exposure.",
    ],
    exampleTitle:
      "Sample Round-Trip Simulated Charges (1 Lot = 75 qty, ₹100 → ₹120)",
    exampleRows: [
      { label: "Brokerage (buy + sell @ ₹20/order)", value: "₹40.00" },
      { label: "STT, Exchange, SEBI, Stamp Duty & GST", value: "~₹28.00" },
      { label: "Approximate Total Round-Trip Charges", value: "~₹68.00" },
    ],
    checklist: [
      "How much daily loss buffer is remaining today?",
      "Where is my exact stop-loss premium before I click Buy/Sell?",
      "Is my lot size rounded down so worst-case loss fits inside 0.25%–1% risk?",
      "Have I checked theta decay / upcoming expiry timing?",
      "Are there major macro/RBI/event announcements that could cause spikes?",
    ],
  },
  {
    id: "drawdown-explained",
    eyebrow: "Guide 03 · Risk Rules",
    title: "Drawdown Explained: Balance vs. Equity, Intraday vs. EOD",
    summary:
      "Understanding exactly how daily loss and trailing drawdown floors move is the single most important skill before placing your first trade.",
    formulaLabel: "Daily Loss Floor Formula",
    formula: "Daily Floor = Start-of-Day Balance × (1 − Daily Loss %)",
    points: [
      "Loss limits are measured on EQUITY (Closed Balance + Live Open P&L), meaning open/floating losses count toward breaches immediately.",
      "Static overall drawdown stays fixed below your starting balance for the life of the evaluation.",
      "On Instant Funding (5% trailing drawdown), the drawdown floor trails your high-water mark upward and locks permanently at your starting balance once you reach +5% profit.",
    ],
    exampleTitle: "Intraday Trailing vs. EOD (End-of-Day) Trailing Drawdown",
    exampleRows: [
      {
        label: "Intraday Trailing",
        value:
          "Floor updates continuously in real time using live equity peaks (including unrealized open profits).",
      },
      {
        label: "EOD Trailing",
        value:
          "Floor updates once per day after market close using closing balance — more breathing room for intraday swings.",
      },
      {
        label: "Breach Lock Rule",
        value:
          "Once peak profit hits +5% on Instant Funding, trailing stops and locks at starting balance.",
      },
    ],
  },
  {
    id: "position-sizing",
    eyebrow: "Guide 04 · Math",
    title: "Position Sizing for NIFTY, BANK NIFTY & FIN NIFTY Options",
    summary:
      "Disciplined traders risk only 0.25% to 1% of account balance per trade so a normal string of losing trades never threatens the account.",
    formulaLabel: "Lot-Sizing Formula",
    formula:
      "Risk Amount = Balance × Risk %   |   Risk/Unit = Entry − Stop   |   Qty = floor(Risk Amount ÷ Risk/Unit)",
    points: [
      "Always round quantity DOWN to the nearest whole lot size — never round up.",
      "Account for simulated charges, bid-ask spread, and slippage when setting stop distances.",
      "Avoid stacking correlated trades: holding a NIFTY Call and a BANK NIFTY Call at the same time usually doubles the same directional risk.",
      "Overnight NRML option positions can gap straight past your stop-loss at the 9:15 AM open; reduce size significantly if carrying overnight.",
    ],
    exampleTitle: "Worked Example (₹1,00,000 Account, 0.5% Risk)",
    exampleRows: [
      { label: "Max Risk per Trade (0.5% of ₹1,00,000)", value: "₹500" },
      {
        label: "Option Entry / Stop-Loss",
        value: "₹120 / ₹110 (₹10 risk/unit)",
      },
      {
        label: "Raw Quantity (₹500 ÷ ₹10)",
        value: "50 units → round down to whole lot",
      },
    ],
  },
];
