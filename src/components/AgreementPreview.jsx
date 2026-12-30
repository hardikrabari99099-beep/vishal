import { useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Printer,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { useSettings } from "../context/SettingsContext";
import { toast } from "sonner";

const SLA_STEPS = [
  {
    num: "01",
    title: "Pass Challenge or Start Instant",
    timing: "Self-paced · INR",
    desc: "Hit your evaluation target without breaching drawdown, or begin directly on an Instant Funding account.",
  },
  {
    num: "02",
    title: "Fast KYC & Agreement Sign",
    timing: "Under 2 hours",
    desc: "Submit PAN + Aadhaar KYC once and sign the exact Funded Trader Agreement previewed above.",
  },
  {
    num: "03",
    title: "Request Profit Withdrawal",
    timing: "UPI · IMPS · NEFT",
    desc: "Request directly from your dashboard with zero minimum/maximum profit caps on Classic accounts.",
  },
  {
    num: "04",
    title: "24-Hour Payout SLA Settlement",
    timing: "Within 24 hours",
    desc: "Approved profit share (70%–90%) settles directly to your Indian bank account with a verifiable UTR proof.",
  },
];

function buildDocuments(brandName, companyName, address, email) {
  return [
    {
      id: "trader-agreement",
      number: "01",
      title: "Sample Funded Trader Agreement",
      meta: "Pre-purchase transparent copy · Effective 2026 · INR Settlement",
      summary:
        "Review the exact terms governing capital allocation, zero personal loss liability, profit splits (70%–90%), and account scaling before paying any challenge fee.",
      clauses: [
        {
          heading: "1. Parties & Scope",
          body: `This Funded Trader Agreement is entered into between ${companyName} (operating ${brandName}, registered at ${address}) and the verified Trader upon passing evaluation or activating Instant Funding.`,
        },
        {
          heading: "2. Capital Allocation & Zero Loss Liability",
          body: `${brandName} allocates funded trading capital strictly from company funds. The Trader bears zero personal liability for market losses inside the funded account; risk is enforced automatically at the stated drawdown limit (20% max drawdown on Classic Funded, 3% daily / 6% overall on Track 02).`,
        },
        {
          heading: "3. Profit Split Structure",
          body: "Track 01 Classic Funded accounts share 70% of net profits with the Trader and 30% with the Company. Track 02 Instant Funding and 1-Step accounts share 80% on 8-day or up to 90% on 15-day payout cycles.",
        },
        {
          heading: "4. Supported Execution Platforms & Segments",
          body: "Funded Classic traders may operate via Zerodha, Angel One, Upstox, Dhan, ATS, or the IndiFunded Web Terminal with no hidden segment restrictions beyond applicable NSE/BSE regulations.",
        },
        {
          heading: "5. No Hidden Rules & Transparent Review",
          body: "No undisclosed profit targets, hidden consistency penalties, or surprise deactivation clauses apply beyond the rules published on the official Rules page at the time of purchase.",
        },
        {
          heading: "6. Account Scaling & Jurisdiction",
          body: "Consistent funded traders are eligible for scheduled capital upgrades up to ₹7,00,000–₹10,00,000. Any dispute shall be resolved fairly through written support review first and governed by Indian law (Surat, Gujarat jurisdiction).",
        },
      ],
    },
    {
      id: "payout-refund-policy",
      number: "02",
      title: "Payout SLA & Fee-Refund Guarantee Policy",
      meta: "24h UPI / IMPS Guarantee · Clear Fee Refund Terms",
      summary:
        "Plain-English breakdown of our 24-hour withdrawal commitment, pre-activation fee-refund guarantee, safety buffer mechanics, and UTR payout verification.",
      clauses: [
        {
          heading: "1. 24-Hour Payout Processing SLA",
          body: "All verified profit withdrawal requests from eligible funded accounts are reviewed and settled within 24 hours via UPI, IMPS, or NEFT directly to the trader's verified Indian bank account.",
        },
        {
          heading: "2. Zero Minimum / Maximum Profit Cap (Classic)",
          body: "On Track 01 Classic Funded accounts, traders may request payouts on any net profit generated without a minimum withdrawal threshold or maximum payout ceiling.",
        },
        {
          heading: "3. Instant Funding 3% Safety Buffer",
          body: "On Instant Funding accounts, the first 3% closed profit builds a permanent safety buffer protecting the account floor. All profits above the 3% buffer are eligible for withdrawal at the selected 80% or 90% split.",
        },
        {
          heading: "4. Pre-Activation & Duplicate Payment Fee Refund Guarantee",
          body: "If a trader has not placed any trade on a newly purchased evaluation account and requests cancellation within 24 hours—or if a duplicate payment/gateway debit occurs—100% of the fee is refunded to the original UPI/bank source within 3–5 working days.",
        },
        {
          heading: "5. Verifiable Payout Proof (Masked UTR)",
          body: `Every settled payout receives an official Payout ID and masked UTR receipt verifiable online at ${brandName}'s Verify Payout page. For billing or payout support, contact ${email}.`,
        },
      ],
    },
  ];
}

function downloadPrintableDocument(doc, brandName, companyName, address) {
  const safeHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${doc.title} — ${brandName}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #111827; max-width: 780px; margin: 40px auto; padding: 0 24px; line-height: 1.65; }
    h1 { font-size: 24px; margin-bottom: 4px; }
    .meta { color: #4b5563; font-size: 13px; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e5e7eb; }
    h2 { font-size: 16px; margin-top: 22px; margin-bottom: 6px; color: #065f46; }
    p { font-size: 14px; margin: 0 0 10px 0; color: #1f2937; }
    .footer { margin-top: 36px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280; }
  </style>
</head>
<body>
  <h1>${doc.title}</h1>
  <div class="meta">${brandName} · ${companyName} · ${doc.meta}</div>
  ${doc.clauses.map((c) => `<h2>${c.heading}</h2><p>${c.body}</p>`).join("\n")}
  <div class="footer">Published pre-purchase sample copy · ${companyName}, ${address}. Print or Save as PDF from your browser (Ctrl/Cmd + P).</div>
</body>
</html>`;

  const blob = new Blob([safeHtml], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${brandName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${doc.id}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast.success(`${doc.title} downloaded — open it to print or save as PDF.`);
}

export default function AgreementPreview() {
  const { settings } = useSettings();
  const brandName = settings?.brand?.name || "IndiFunded";
  const companyName =
    settings?.trust?.company?.legal_name ||
    settings?.contact?.company ||
    "BRVS Education Pvt Ltd";
  const address =
    settings?.trust?.company?.address ||
    settings?.contact?.address ||
    "Unique Square, Causeway, Katargam, Surat, Gujarat, India";
  const email =
    settings?.trust?.company?.email ||
    settings?.contact?.email ||
    "support@indifunded.com";

  const docs = buildDocuments(brandName, companyName, address, email);
  const [activeDoc, setActiveDoc] = useState(null);

  return (
    <section
      id="agreement-guarantee"
      data-reveal="fade"
      className="scroll-mt-24"
      data-testid="agreement-preview-section"
    >
      <div className="rounded-2xl border border-[var(--border-hi)] bg-[var(--bg-1)] p-6 md:p-8 lg:p-10 space-y-8">
        <div className="max-w-3xl">
          <div className="text-xs font-medium text-[var(--emerald)] tracking-wide">
            Read Before You Pay · Full Legal &amp; Payout Transparency
          </div>
          <h2 className="font-display text-2xl sm:text-3xl md:text-4xl mt-1.5 text-balance">
            Sample Trader Agreement &amp; 24-Hour Payout Guarantee
          </h2>
          <p className="text-sm text-[var(--muted)] mt-2.5 leading-relaxed">
            Most prop firms hide their real contract until after checkout. Read
            or download our exact Funded Trader Agreement and Payout &amp;
            Fee-Refund Policy right now before spending a single rupee.
          </p>
        </div>

        {/* 2 Document Preview Cards */}
        <div data-reveal data-stagger className="grid md:grid-cols-2 gap-5">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="anim-card rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-6 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="text-xs text-[var(--muted-2)]">
                  {doc.number}. {doc.meta}
                </div>
                <h3 className="font-display text-xl text-[var(--text)]">
                  {doc.title}
                </h3>
                <p className="text-sm text-[var(--muted)] leading-relaxed">
                  {doc.summary}
                </p>
                <div className="pt-2 space-y-1.5 text-xs text-[var(--muted)]">
                  {doc.clauses.slice(0, 3).map((c) => (
                    <div key={c.heading} className="flex items-start gap-2">
                      <CheckCircle2
                        size={14}
                        className="text-[var(--emerald)] shrink-0 mt-0.5"
                      />
                      <span>{c.heading}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setActiveDoc(doc)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hi)] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <FileText size={14} /> Preview Agreement
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadPrintableDocument(
                      doc,
                      brandName,
                      companyName,
                      address,
                    )
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-1)] hover:border-[var(--accent-hi)] text-[var(--text)] text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Download size={14} /> Download Copy
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Visual Payout Unlock & 24h SLA Timeline */}
        <div className="pt-6 border-t border-[var(--border)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h3 className="font-display text-xl text-[var(--text)]">
                Payout Unlock &amp; 24-Hour SLA Timeline
              </h3>
              <p className="text-xs text-[var(--muted)] mt-1">
                Exact path from passing your evaluation to money hitting your
                UPI or bank account.
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} className="text-[var(--emerald)]" /> 24h SLA
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Wallet size={14} className="text-[var(--emerald)]" /> UPI /
                IMPS / NEFT
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[var(--emerald)]" /> Zero
                Loss Liability
              </span>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {SLA_STEPS.map((step) => (
              <div
                key={step.num}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-2"
              >
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[var(--emerald)] font-semibold">
                    Step {step.num}
                  </span>
                  <span className="text-[var(--muted-2)]">{step.timing}</span>
                </div>
                <div className="font-display text-base text-[var(--text)]">
                  {step.title}
                </div>
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Full Agreement Modal Preview */}
      <Dialog
        open={Boolean(activeDoc)}
        onOpenChange={(open) => !open && setActiveDoc(null)}
      >
        <DialogContent className="bg-[var(--bg-1)] border-[var(--border-hi)] text-[var(--text)] max-w-2xl max-h-[85vh] overflow-y-auto">
          {activeDoc && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display text-2xl">
                  {activeDoc.title}
                </DialogTitle>
                <p className="text-xs text-[var(--muted)]">
                  {brandName} · {companyName} · {activeDoc.meta}
                </p>
              </DialogHeader>

              <div className="space-y-4 py-2">
                {activeDoc.clauses.map((c) => (
                  <div
                    key={c.heading}
                    className="pb-3.5 border-b border-[var(--border)] last:border-b-0"
                  >
                    <h4 className="text-sm font-semibold text-[var(--emerald)]">
                      {c.heading}
                    </h4>
                    <p className="text-sm text-[var(--muted)] mt-1 leading-relaxed">
                      {c.body}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-2)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-hi)] transition-colors"
                >
                  <Printer size={14} /> Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadPrintableDocument(
                      activeDoc,
                      brandName,
                      companyName,
                      address,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hi)] text-white text-xs font-semibold transition-colors"
                >
                  <Download size={14} /> Download Copy
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
