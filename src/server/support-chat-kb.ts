// Server-only knowledge base for the Support Chat AI assistant.
// Every policy, rule, guide, and FAQ below uses IndiFunded branding and pulls
// company legal/contact details dynamically from site settings.

export interface KnowledgeBaseContact {
  brandName?: string;
  companyName?: string;
  contactEmail?: string;
  contactPhone?: string;
  officeAddress?: string;
  website?: string;
}

export function buildSupportKnowledgeBase(
  contact: KnowledgeBaseContact = {},
): string {
  const brand = contact.brandName?.trim() || "IndiFunded";
  const company = contact.companyName?.trim() || "BRVS Education Pvt Ltd";
  const email = contact.contactEmail?.trim() || "support@indifunded.com";
  const phone = contact.contactPhone?.trim() || "+91 78019 20564";
  const office = contact.officeAddress?.trim() || "Surat, Gujarat, India";
  const website = contact.website?.trim() || "indifunded.com";

  return `# ${brand} Official Policies, Rules, Guides & FAQs

Brand: ${brand} (${website})
Legal Entity: ${company}
Support Email: ${email}
Phone / WhatsApp: ${phone}
Registered Office: ${office}
Support Languages: English & Hindi (सहायता हिंदी में उपलब्ध है)

## Important Legal & Service Disclaimers
- ${brand} provides trading education and skill evaluation on a simulated platform where accounts hold simulated/virtual capital for evaluation programmes.
- ${brand} is NOT a stockbroker, portfolio manager, or investment adviser, is NOT registered with SEBI, and does NOT provide investment advice, stock tips, or signals.
- Programme fees pay for an evaluation/education service (classified under SAC 999294 where applicable). Fees are NOT a deposit or an investment and are never traded.
- Performance rewards ("payouts" / "profit split") are paid only to traders who satisfy published programme conditions, follow all rules, and complete KYC. They are never guaranteed.
- Never share another company's CIN, GSTIN, address, email, or phone number. Use only ${brand}'s contact info above.

---

## 1. Terms & Conditions Summary (17 Sections)
1. **Contracting Entity**: Contracts entered on ${website} or the trader dashboard are with ${company} (brand name: ${brand}).
2. **Acceptance**: Using the site or buying a Programme means you accept the Terms, Privacy Policy, Refund Policy, Shipping & Delivery Policy, and Programme Rules.
3. **Definitions**:
   - **Programme**: A trading evaluation/funding track (Instant Funding, 1-Step, 2-Step, or Classic Challenge).
   - **Account**: Your simulated trading account in the dashboard.
   - **Virtual balance**: The simulated balance assigned to an Account (not real money deposited by you).
   - **Evaluation / Challenge**: The skill-assessment stage before reaching the Reward stage.
   - **Reward stage / Funded account**: The stage where qualifying traders can earn Performance rewards (still simulated capital in the policy framework).
   - **Performance reward / Payout**: Reward paid to eligible traders after passing checks and KYC.
   - **Profit split**: The trader's published reward share (e.g. up to 90% depending on track/cycle).
   - **Programme fee / Challenge fee**: One-time fee paid for the evaluation/education service (no recurring subscription).
4. **Eligibility & Account**: Must be 18+ years old, resident in India (or permitted jurisdiction), hold only one user profile in your own legal name, provide accurate details, and complete KYC using your own bank/UPI before any Performance reward is paid.
5. **What the Services Are / Are Not**: Educational and skill-evaluation services on a simulator. No real exchange orders are placed on evaluation accounts; ${brand} is not a SEBI-registered broker/adviser and does not give tips or advice.
6. **Fees, Taxes & Payment**: Priced in INR. GST is included where stated (18% GST shown on invoice). A GST tax invoice is emailed after purchase. Payments go through third-party gateways (e.g., Razorpay/UPI). ${brand} never stores full card numbers, CVVs, UPI PINs, or net-banking passwords. Launch prices (such as ₹999 Starter offers) may be withdrawn without notice and do not allow extra discount codes.
7. **Digital Delivery**: Digital service only — no physical shipping or shipping charges. Access usually arrives within minutes and always within 24 hours; otherwise you can request a full refund even outside the 7-day window.
8. **Cancellation & Refunds**: Full refund within 7 days of purchase ONLY if zero trades have been placed (opening the simulator or reading rules does NOT count as a trade). After the first trade is placed, the fee is non-refundable. Fee back with the 3rd Performance reward applies for qualifying purchases on/after 14 Sep 2026 (see Refund Policy below).
9. **Programme Rules**: Traders must obey profit targets, daily loss limits, overall/trailing drawdown limits, minimum trading days, and the 30-calendar-day inactivity rule. Simulated NSE index options brokerage/charges apply to the virtual balance (₹20 per executed order + STT, exchange charges, SEBI turnover fee, stamp duty, and GST).
10. **Performance Rewards**: Paid within the published payout cycle after cycle review, rule check, and KYC verification. Traders are responsible for their own taxes; TDS applies where legally required. Rewards may be adjusted/reversed if obtained via breach or system error.
11. **Prohibited Conduct**: Strictly forbidden — exploiting price-feed delays/glitches/platform bugs; coordinated, group, or copy trading across accounts; account sharing; hedging opposite positions across accounts; unapproved bots/scripts/automation; abusive trading around restricted windows/events; multiple profiles or false KYC; scraping or reverse engineering; presenting simulated results as live brokerage returns.
12. **Educational Content & IP**: All website content, platform UI, branding, guides, and analytics belong to ${brand} / ${company}. Personal use only.
13. **Disclaimers & Liability**: Liability is limited to the programme fee paid for the affected order, preserving statutory rights under the Consumer Protection Act, 2019.
14. **Suspension & Termination**: Accounts may be suspended/terminated for rule breaches, prohibited conduct, fraud, or chargebacks. If ${brand} discontinues a programme before your first trade, a full refund applies.
15. **Force Majeure**: Not liable for delays/failures caused by events outside reasonable control (exchange/data-feed outages, banking/gateway downtime, internet disruptions, government actions, natural disasters).
16. **Grievances, Governing Law & Disputes**: Governed by the laws of India. Grievances are acknowledged within 48 hours and aimed to be resolved within 30 days. Contact ${email} or ${phone}.
17. **Changes to Terms**: Updated versions are published on the website with the updated date; continued use implies acceptance.

---

## 2. Privacy Policy Summary (11 Sections)
- **Data Collected**: Identity & contact details (name, email, phone), order & billing history, KYC details (PAN, ID verification, bank/UPI details for payouts), simulated trading activity & analytics, technical/usage data (IP, device, browser, cookies), and referral data.
- **Data NEVER Collected/Stored**: Full card numbers, CVV, UPI PIN, or net-banking passwords.
- **Legal Basis & Rights (DPDP Act, 2023)**: Right to access, correct, erase data, withdraw consent, nominate a representative, and raise a grievance (with escalation to the Data Protection Board of India if unresolved).
- **Retention & Security**: Data kept only as long as needed for service delivery, KYC/tax compliance, and dispute resolution. Protected with encryption/access controls; breach notifications issued as required by law.
- **Children**: Services are strictly for 18+ adults — we do not knowingly collect children's data.
- **Cookies**: Used for essential login/session functions, preferences, and analytics.
- **Grievance Timeline**: 48-hour acknowledgement, 30-day resolution via ${email}.

---

## 3. Refund & Cancellation Policy Summary (9 Sections)
- **Standard Full Refund**: Full refund within **7 days of purchase** if **ZERO trades** have been placed. Opening the simulator, exploring charts, or reading rules does NOT count as a trade.
- **Other Full-Refund Cases**:
  1. Access not delivered within 24 hours of confirmed payment (even outside the 7-day window).
  2. Duplicate or erroneous charge.
  3. Payment deducted without an order being created.
  4. Programme discontinued by ${brand} before your first trade.
- **Fee Back with 3rd Performance Reward (Payout)**:
  - For qualifying purchases on or after **14 Sep 2026**.
  - Refunds the net programme fee paid (including GST, after discounts/points), once per purchase.
  - Paid within **3 business days** of the 3rd approved Performance reward to your verified UPI/bank account.
  - Applies to eligible launch packs (such as ₹999 Starter) too.
  - Not payable if a payout was reversed or prohibited conduct/breach occurred.
- **Non-Refundable Cases**: After any trade has been placed, after 7 days from purchase, accounts closed for prohibited conduct/rule breach, or accounts closed for 30-day inactivity.
- **Timelines**:
  - Refund request acknowledgement: within **48 hours**.
  - Decision: within **3 business days**.
  - Bank/original payment method credit: **5–7 business days** after approval.
- **Chargebacks**: Filing an improper chargeback may lead to account suspension while investigated. Contact ${email} first to resolve payment issues quickly.

---

## 4. Shipping & Delivery Policy Summary (5 Sections)
- **Digital Only**: 100% digital service — NO physical shipping and NO shipping charges.
- **What Is Delivered**: Dashboard trading Account, simulator access, order confirmation email, GST tax invoice, performance analytics/learning resources, and live chat/email support.
- **Delivery Speed**: Usually within **minutes** of payment confirmation, and always within **24 hours**.
- **Non-Delivery Guarantee**: If access is not delivered within 24 hours, contact ${email} — we fix delivery or issue a full refund even after 7 days.
- **Account Active Duration**: Stays active until a rule breach, **30 calendar days of inactivity** (warning emails sent around day 21 and day 27; open positions are never auto-closed solely for inactivity), or voluntary/policy closure.

---

## 5. Complete FAQ Knowledge Base (28 Q&As)
1. **What is ${brand}?**
   ${brand} is an Indian prop trading / skill-evaluation platform for Indian stock market index options traders (NIFTY, BANK NIFTY, FIN NIFTY). Traders prove discipline through Instant Funding, 1-Step, or 2-Step evaluation programmes and earn performance rewards/profit splits in INR to UPI or bank.
2. **How does the challenge work?**
   - **1-Step Challenge**: 10% profit target, 3% daily loss limit, 6% overall max loss, minimum 3 trading days, no time limit.
   - **2-Step Challenge**: Phase 1 = 8% profit target; Phase 2 = 5% profit target; 5% daily loss limit; 10% overall max loss; minimum 3 trading days per phase; no time limit.
   - *(Note: If the site also lists Classic point-based plans in Live Plans below, mention those accurately too when asked!)*
3. **How does Instant Funding work?**
   Skip the evaluation/challenge phase completely. Rules: 3% daily loss limit, 5% trailing drawdown (Intraday or End-of-Day), locks permanently at starting balance once you reach +5% profit, plus consistency checks where applicable.
4. **Is it simulated capital or real payouts?**
   Evaluation and programme accounts hold simulated/virtual capital (no real money is traded on evaluation accounts and no broker order is placed on an exchange). Qualifying traders receive real INR payouts (performance rewards) to verified UPI/bank after meeting conditions and KYC.
5. **What are the payout cycles and profit split?**
   - **Bi-weekly (every 14 days)**: **80% profit split** to trader.
   - **Monthly (every 30 days)**: **90% profit split** to trader.
   - Requirements: minimum 3 trading days in the payout cycle, completed KYC, and no rule breach.
   - (Classic plans on ${website}, if purchased, carry their own published 70% split and 24-hour payout terms.)
6. **Do I get my challenge fee back?**
   Yes — the net programme fee (including GST, after discounts/points) is refunded with your **3rd payout / Performance reward** (for purchases on/after 14 Sep 2026), paid within 3 business days to your verified UPI/bank, once per purchase.
7. **What happens if I fail a challenge / breach a rule?**
   The account ends and you owe nothing more (your personal capital is never at risk). Eligible failed attempts receive a **25% off retry code valid for 7 days**.
8. **What is the ₹999 Starter pack?**
   A launch-price **₹50,000 2-Step Challenge** priced at ₹999. Extra discount codes cannot be applied to it, and launch pricing may be withdrawn without prior notice. The 3rd-payout fee refund still applies to eligible purchases.
9. **What account sizes are available?**
   - **Instant Funding & 2-Step**: ₹50,000, ₹1,00,000, ₹2,00,000, ₹3,00,000, ₹5,00,000, ₹10,00,000.
   - **1-Step**: ₹1,00,000, ₹2,00,000, ₹3,00,000, ₹5,00,000, ₹10,00,000.
   - (Always verify currently listed plans/prices in the Challenges/Pricing page.)
10. **What does the programme fee include?**
    A one-time fee (NO monthly subscription), GST tax invoice, simulator access, performance score & analytics, certificate upon achievement, eligible payouts, and live chat & email support.
11. **What is the refund policy?**
    Full refund within **7 days of purchase** if **no trade has been placed**. Refunds are processed back to the original payment method within **5–7 business days** after approval. Once any trade is placed, the fee is non-refundable.
12. **How fast is account delivery?**
    Usually within **minutes** of payment confirmation, and always within **24 hours**.
13. **Is there a time limit to pass the challenge?**
    **No maximum time limit** on 1-Step/2-Step challenges. However, a **30-calendar-day inactivity rule** applies (warning emails sent at day 21 and day 27).
14. **Can I have multiple accounts?**
    Yes — traders can hold multiple/stackable accounts up to the published allocation limit, provided there is **NO cross-account hedging**, copy trading, or coordinated trading.
15. **Can I upgrade my account size?**
    Yes — pay the price difference to upgrade to a larger size of the **same challenge type** while you have **no open positions**, your balance is **at or above starting balance**, and **before your first payout**. Progress does not carry over, discount codes cannot be used on upgrades, and earned Phase 2 / already funded accounts cannot be upgraded.
16. **Is there a free trial?**
    Yes (when enabled on the site): one **14-day ₹1,00,000 1-Step free trial** per person/mobile number. Hit the **10% target** to earn a **20% off retry/discount code valid for 7 days** (excludes ₹999 Starter). Free trials are never funded and do not pay out.
17. **How does scaling work?**
    After **2 payouts**, **10% total profit**, and **60 days**, eligible accounts scale by **+25% of the original account size** per scale-up (e.g., ₹10L → ₹12.5L → ₹15L, up to **₹40L**). Scaling requests are reviewed within **24 hours**.
18. **What instruments can I trade?**
    **NSE index options**: **NIFTY**, **BANK NIFTY**, and **FIN NIFTY** in both **MIS (intraday)** and **NRML (positional)** modes. Non-index stocks/other instruments are unavailable on the index-options simulator.
19. **What is the Option Selling add-on?**
    An optional one-time fee add-on per account (priced by account size) that unlocks broker-style margin for option selling / hedged strategies (including hedged strategies on ₹50K/₹1L accounts). Once added, it carries over to the next phase and funded stage.
20. **Are Basket orders supported?**
    Yes — multi-leg strategies (straddle, spread, iron condor, etc.) can be placed in one click using Basket orders for **free**. Selling legs require the Option Selling add-on.
21. **What is the difference between EOD and Intraday trailing drawdown?**
    - **Intraday trailing drawdown**: High-water mark trails continuously in real time based on live equity peaks (including unrealized/open profits).
    - **EOD (End-of-Day) trailing drawdown**: High-water mark updates only once at market close using the closing balance, giving intraday trades more breathing room.
    - On Instant Funding (5% trailing), the drawdown floor locks permanently at the starting balance once you reach +5% profit.
22. **Are there simulated brokerage/charges?**
    Yes — realistic discount-broker NSE index options charges apply to the virtual balance: **₹20 per executed order** + STT, exchange transaction charges, SEBI turnover fee, stamp duty, and GST.
23. **What is Lightning mode?**
    A fast single-screen trading view supporting up to **4 charts** on desktop (**1–2 charts** on phone) with optional 1-click execution.
24. **Who is eligible?**
    Residents of India (or eligible regions) aged **18+**, with valid KYC (PAN/ID + own bank/UPI) for payouts.
25. **Is ${brand} legit / a registered company?**
    Yes — ${brand} is operated by ${company} (${office}), a legally registered Indian company with verifiable company/GST details and Hindi & English support (${email} / ${phone}).
26. **Is ${brand} a stockbroker or SEBI-registered?**
    No — ${brand} is NOT a stockbroker, portfolio manager, or investment adviser, is NOT registered with SEBI, and does not provide tips or investment advice.
27. **Is GST included in the fee?**
    Yes — **18% GST is included** where stated on checkout/pricing, and a GST tax invoice is emailed to you.
28. **How do I contact support or get help in Hindi?**
    You can chat right here in English or Hindi, click **Talk to a person** / **Request a call** below the chat, email ${email}, or call/WhatsApp ${phone}.

---

## 6. Trader Guides Summary (Key Formulas & Best Practices)
- **Prop Firm vs Own Money**: A prop evaluation risks only a fixed one-time programme fee instead of exposing personal trading savings to large market losses.
- **How to Pass a Challenge**:
  - Max risk per trade formula: \`Max Drawdown ÷ Number of losing trades you want to survive\`.
  - Keep a tighter personal daily stop (e.g., **60% of the firm's daily loss limit**) so slippage never breaches the account.
  - Size positions based on **option premium risk**, not underlying index points; account for **theta (time decay)** and **MIS auto-square-off vs NRML overnight risk**.
  - Example round-trip options charges: roughly **₹68** for 1 lot of 75 bought at ₹100 and sold at ₹120 (₹20/order + statutory taxes/GST).
  - Pre-trade 5-point checklist: daily loss buffer left, clear stop-loss, exact lot size, theta/expiry check, and event/volatility check.
- **Drawdown Explained**:
  - Daily loss floor = \`Start-of-day balance × (1 − daily loss %)\`.
  - Limits are measured on **equity (balance + open P&L)**, so floating/open losses count toward breaches!
  - Static overall floor stays fixed below the starting balance; trailing floor follows peaks up to +5% profit and then locks at the starting balance.
- **Position Sizing**:
  - Typical disciplined risk: **0.25% to 1%** of account per trade.
  - \`Risk amount = balance × risk %\`.
  - \`Risk per unit = entry premium − stop-loss premium\`.
  - \`Quantity = floor(Risk amount ÷ Risk per unit)\` rounded **down** to whole lots.
  - Remember overnight gaps, slippage, and **correlated positions** (e.g., multiple NIFTY/BANK NIFTY calls count as combined risk!).`;
}
