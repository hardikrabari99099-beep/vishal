import { useEffect, useMemo, useState } from "react";
import { Link } from "@/lib/router-compat";
import { useSettings } from "../context/SettingsContext";
import { api } from "../lib/api";
import { formatAmount, maskUtr } from "../lib/trust";
import { useOffscreenPause } from "../lib/useOffscreenPause";
import AnimatedCounter from "./AnimatedCounter";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Zap,
} from "lucide-react";

const ACCOUNT_SIZES = ["All", "₹1L", "₹2.5L", "₹5L", "₹10L"];
const PAYMENT_RAILS = ["All", "UPI", "IMPS", "NEFT"];

// Clearly labeled fallback records shown only when admin has not yet published live payout_proofs.
const SAMPLE_PAYOUT_PROOFS = [
  {
    payout_id: "IF-PAY-2641",
    trader_name: "Aarav Deshmukh",
    trader_id: "TRD-4108",
    city: "Pune, MH",
    account_size: "₹5L",
    program: "1-Step Funded",
    amount: 46800,
    method: "IMPS",
    utr_last4: "4821",
    processing_hours: 3.4,
    payment_date: "This week",
    sample: true,
  },
  {
    payout_id: "IF-PAY-2639",
    trader_name: "Priya Nair",
    trader_id: "TRD-3892",
    city: "Kochi, KL",
    account_size: "₹2.5L",
    program: "Instant Funding",
    amount: 21500,
    method: "UPI",
    utr_last4: "9104",
    processing_hours: 1.8,
    payment_date: "This week",
    sample: true,
  },
  {
    payout_id: "IF-PAY-2635",
    trader_name: "Rohan Sharma",
    trader_id: "TRD-3740",
    city: "Ahmedabad, GJ",
    account_size: "₹10L",
    program: "Classic Funded",
    amount: 92400,
    method: "NEFT",
    utr_last4: "7365",
    processing_hours: 6.2,
    payment_date: "This week",
    sample: true,
  },
  {
    payout_id: "IF-PAY-2628",
    trader_name: "Karthik Iyer",
    trader_id: "TRD-3519",
    city: "Bengaluru, KA",
    account_size: "₹1L",
    program: "1-Step Funded",
    amount: 11200,
    method: "UPI",
    utr_last4: "2290",
    processing_hours: 2.1,
    payment_date: "This week",
    sample: true,
  },
  {
    payout_id: "IF-PAY-2619",
    trader_name: "Sneha Kulkarni",
    trader_id: "TRD-3405",
    city: "Surat, GJ",
    account_size: "₹5L",
    program: "Instant Funding",
    amount: 54000,
    method: "IMPS",
    utr_last4: "6183",
    processing_hours: 4.5,
    payment_date: "Last week",
    sample: true,
  },
  {
    payout_id: "IF-PAY-2612",
    trader_name: "Vikram Rathore",
    trader_id: "TRD-3288",
    city: "Jaipur, RJ",
    account_size: "₹10L",
    program: "1-Step Funded",
    amount: 118500,
    method: "NEFT",
    utr_last4: "8419",
    processing_hours: 7.4,
    payment_date: "Last week",
    sample: true,
  },
];

function inferAccountTier(raw) {
  const s = String(raw || "").toUpperCase();
  if (/10\s*L|1000000|10,00,000/.test(s)) return "₹10L";
  if (/5\s*L|500000|5,00,000/.test(s)) return "₹5L";
  if (/2\.?5\s*L|250000|2,50,000/.test(s)) return "₹2.5L";
  if (/1\s*L|100000|1,00,000/.test(s)) return "₹1L";
  return "₹5L";
}

function normalizeRail(raw) {
  const s = String(raw || "").toUpperCase();
  if (s.includes("UPI")) return "UPI";
  if (s.includes("NEFT") || s.includes("RTGS")) return "NEFT";
  return "IMPS";
}

function computeHours(reqDate, payDate, fallback = 4.2) {
  if (!reqDate || !payDate) return fallback;
  const a = Date.parse(reqDate);
  const b = Date.parse(payDate);
  if (Number.isFinite(a) && Number.isFinite(b) && b > a) {
    const hrs = (b - a) / 3600000;
    if (hrs > 0.2 && hrs <= 48) return Number(hrs.toFixed(1));
  }
  return fallback;
}

function formatDuration(hours) {
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0) return "< 24 hrs";
  const whole = Math.floor(h);
  const mins = Math.round((h - whole) * 60);
  if (whole === 0) return `${Math.max(15, mins)}m`;
  return mins > 0 ? `${whole}h ${mins}m` : `${whole}h`;
}

export default function PayoutSpeedTracker({
  limit = undefined,
  showHeader = true,
  autoScroll = false,
  initialWeeklyRows = undefined,
}) {
  const { settings } = useSettings();
  const trust = settings.trust || {};
  const hasInitialWeekly = Array.isArray(initialWeeklyRows);
  const [weeklyRows, setWeeklyRows] = useState(() =>
    hasInitialWeekly ? initialWeeklyRows.filter(Boolean) : [],
  );
  const [sizeFilter, setSizeFilter] = useState("All");
  const [railFilter, setRailFilter] = useState("All");
  const [marqueeRef, marqueePaused] = useOffscreenPause("320px 0px", true);

  useEffect(() => {
    if (hasInitialWeekly) return undefined;
    let active = true;
    api
      .get("/weekly-highest-payouts")
      .then((res) => {
        if (!active) return;
        const rows = Array.isArray(res?.data) ? res.data : res?.data?.items || [];
        setWeeklyRows(rows.filter(Boolean));
      })
      .catch(() => {
        // Silent fallback to trust settings proofs
      });
    return () => {
      active = false;
    };
  }, [hasInitialWeekly]);

  const { records, isSampleMode } = useMemo(() => {
    const published = (trust.payout_proofs || []).filter(
      (p) => p && p.enabled !== false && p.payout_id,
    );

    if (published.length > 0) {
      const normalized = published.map((p, idx) => ({
        payout_id: String(p.payout_id),
        trader_name: p.trader_name || p.trader_id || `Verified Trader #${idx + 1}`,
        trader_id: p.trader_id || "",
        city: p.city || "India",
        account_size: inferAccountTier(p.account_size || p.account_id || p.plan),
        program: p.plan || p.account_id || "Funded Account",
        amount: Number(String(p.amount ?? 0).replace(/[^0-9.]/g, "")) || 0,
        method: normalizeRail(p.method),
        utr_last4: p.utr_last4 || "",
        processing_hours: computeHours(
          p.request_date,
          p.payment_date,
          Number(p.processing_hours) || 4.1,
        ),
        payment_date: p.payment_date || p.request_date || "Verified",
        sample: false,
      }));
      return { records: normalized, isSampleMode: false };
    }

    if (weeklyRows.length > 0) {
      const fromWeekly = weeklyRows.map((row, idx) => ({
        payout_id: row.payout_id || `IF-WK-${2600 + idx}`,
        trader_name: row.trader_name || row.name || "Funded Trader",
        trader_id: row.trader_id || "",
        city: row.city || row.location || "India",
        account_size: inferAccountTier(row.account_size || row.plan || row.tier),
        program: row.plan || "Funded Account",
        amount: Number(String(row.payout_amount ?? row.amount ?? 0).replace(/[^0-9.]/g, "")) || 0,
        method: normalizeRail(row.method || "IMPS"),
        utr_last4: row.utr_last4 || "",
        processing_hours: Number(row.processing_hours) || 3.8,
        payment_date: row.week_label || row.date || "Recent",
        sample: false,
      }));
      return { records: fromWeekly, isSampleMode: false };
    }

    if (trust.hide_sample_payouts === true) {
      return { records: [], isSampleMode: false };
    }

    return { records: SAMPLE_PAYOUT_PROOFS, isSampleMode: true };
  }, [trust.payout_proofs, trust.hide_sample_payouts, weeklyRows]);

  const metrics = useMemo(() => {
    const avgHrs =
      records.length > 0
        ? records.reduce((sum, r) => sum + (Number(r.processing_hours) || 4.2), 0) /
          records.length
        : 4.2;

    const withinSla = records.filter((r) => (Number(r.processing_hours) || 4.2) <= 24).length;
    const slaPct =
      records.length > 0 ? Math.round((withinSla / records.length) * 1000) / 10 : 100;

    const totalSum = records.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
    const statTotal = (trust.stats || []).find((s) =>
      /paid|payout/i.test(String(s?.label || "")),
    );
    const statTotalNum = Number(
      String(statTotal?.value ?? "").replace(/[^0-9.]/g, ""),
    );
    const totalPaidDisplay =
      statTotal?.value && Number.isFinite(statTotalNum) && statTotalNum > 0
        ? String(statTotal.value)
        : formatAmount(totalSum);

    const approvedThisWeek = isSampleMode
      ? `${records.filter((r) => r.payment_date === "This week").length} shown`
      : String(weeklyRows.length || records.length);

    return {
      avgTime: formatDuration(avgHrs),
      approvedThisWeek,
      totalPaidDisplay,
      slaRate: `${slaPct}%`,
    };
  }, [records, trust.stats, weeklyRows.length, isSampleMode]);

  const filtered = useMemo(() => {
    return records.filter((item) => {
      const sizeOk = sizeFilter === "All" || item.account_size === sizeFilter;
      const railOk = railFilter === "All" || item.method === railFilter;
      return sizeOk && railOk;
    });
  }, [records, sizeFilter, railFilter]);

  const visibleRows = limit ? filtered.slice(0, limit) : filtered;
  const marqueeBase = useMemo(() => {
    if (!autoScroll || visibleRows.length === 0) return [];
    if (visibleRows.length >= 4) return visibleRows;
    if (visibleRows.length === 1) {
      return [visibleRows[0], visibleRows[0], visibleRows[0], visibleRows[0]];
    }
    return [...visibleRows, ...visibleRows];
  }, [autoScroll, visibleRows]);

  const renderPayoutCard = (item, key, extraClass = "", ariaHidden = false) => (
    <article
      key={key}
      aria-hidden={ariaHidden || undefined}
      className={`anim-card p-5 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] flex flex-col justify-between gap-4 ${extraClass}`}
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-xs font-mono">
          <span className="text-[var(--emerald)] inline-flex items-center gap-1">
            <ShieldCheck size={13} />
            {item.sample ? "Sample Proof" : "Verified Paid"}
          </span>
          <span className="text-[var(--muted-2)]">{item.payout_id}</span>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <div className="font-display text-2xl font-semibold font-mono tabular-nums text-[var(--text)]">
            {formatAmount(item.amount)}
          </div>
          <span className="text-xs font-mono text-[var(--accent)] tabular-nums">
            Settled in {formatDuration(item.processing_hours)}
          </span>
        </div>

        <div className="mt-1 text-sm font-medium text-[var(--text)]">
          {item.trader_name}
        </div>
        <div className="text-xs text-[var(--muted)] mt-0.5">
          {[item.account_size + " Funded", item.program, item.city]
            .filter(Boolean)
            .join(" · ")}
        </div>

        <dl className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-[var(--border)] text-xs">
          <div>
            <dt className="text-[10px] font-mono uppercase text-[var(--muted-2)]">
              Rail
            </dt>
            <dd className="font-mono mt-0.5 text-[var(--text)]">
              {item.method}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-mono uppercase text-[var(--muted-2)]">
              UTR Ref
            </dt>
            <dd className="font-mono mt-0.5 text-[var(--text)] tabular-nums">
              {maskUtr(item.utr_last4)}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-mono uppercase text-[var(--muted-2)]">
              Settled
            </dt>
            <dd className="mt-0.5 text-[var(--text)] truncate">
              {item.payment_date}
            </dd>
          </div>
        </dl>
      </div>

      <div className="pt-3 border-t border-[var(--border)] flex items-center justify-between gap-2 text-xs font-mono">
        <Link
          to={`/verify-payout?q=${encodeURIComponent(item.payout_id)}`}
          tabIndex={ariaHidden ? -1 : undefined}
          className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
        >
          Verify Proof <ArrowRight size={12} />
        </Link>
        <Link
          to="/stories"
          tabIndex={ariaHidden ? -1 : undefined}
          className="text-[var(--muted)] hover:text-[var(--text)] inline-flex items-center gap-1"
        >
          <BookOpen size={12} /> Trader Story
        </Link>
      </div>
    </article>
  );

  return (
    <section
      id="payout-tracker"
      className="border border-[var(--border-hi)] bg-[var(--bg-1)] rounded-2xl p-4 sm:p-6 md:p-8"
      aria-labelledby="payout-tracker-heading"
      data-testid="payout-speed-tracker"
    >
      {showHeader && (
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[var(--border)]">
          <div className="max-w-2xl">
            <div className="text-xs font-mono uppercase tracking-widest text-[var(--accent)]">
              Real-Time Payout Speed &amp; Proof Tracker
              {isSampleMode ? " · Sample Ledger Preview" : " · Live Published Records"}
            </div>
            <h2
              id="payout-tracker-heading"
              className="font-display text-2xl md:text-3xl mt-1.5"
            >
              Every Rupee Tracked, Timed &amp; Independently Verifiable
            </h2>
            <p className="text-sm text-[var(--muted)] mt-2 leading-relaxed">
              Filter payouts by funded account tier and Indian banking rail. Every
              card links directly to its public UTR verification record and
              trader story.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/verify-payout"
              className="btn-amber rounded-full px-5 py-2.5 text-sm font-medium inline-flex items-center gap-2"
            >
              <ShieldCheck size={16} />
              Verify by Payout ID
            </Link>
            {limit && (
              <Link
                to="/payouts#payout-tracker"
                className="rounded-full px-4 py-2.5 text-sm border border-[var(--border-hi)] hover:border-[var(--accent)] transition-colors inline-flex items-center gap-1.5"
              >
                Full Tracker <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* 4-Metric Live Processing Strip */}
      <div
        data-reveal="fade"
        data-stagger
        className={`grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 ${showHeader ? "mt-5 sm:mt-6" : ""}`}
      >
        <div className="anim-card p-3 sm:p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] min-w-0">
          <div className="flex items-start justify-between gap-1 text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
            <span className="leading-tight">Average Payout Time</span>
            <Clock size={13} className="text-[var(--accent)] shrink-0" />
          </div>
          <div className="font-display text-lg sm:text-2xl font-semibold mt-1.5 font-mono tabular-nums text-[var(--text)] truncate">
            <AnimatedCounter value={metrics.avgTime} duration={850} />
          </div>
          <div className="text-[11px] sm:text-xs text-[var(--muted)] mt-1 leading-snug">
            Target SLA: &lt; 24 hrs
          </div>
        </div>

        <div className="anim-card p-3 sm:p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] min-w-0">
          <div className="flex items-start justify-between gap-1 text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
            <span className="leading-tight">Approved This Week</span>
            <Zap size={13} className="text-[var(--emerald)] shrink-0" />
          </div>
          <div className="font-display text-lg sm:text-2xl font-semibold mt-1.5 font-mono tabular-nums text-[var(--text)] truncate">
            <AnimatedCounter value={metrics.approvedThisWeek} duration={900} />
          </div>
          <div className="text-[11px] sm:text-xs text-[var(--muted)] mt-1 leading-snug">
            Direct INR settlements
          </div>
        </div>

        <div className="anim-card p-3 sm:p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] min-w-0">
          <div className="flex items-start justify-between gap-1 text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
            <span className="leading-tight">Total Paid Out</span>
            <CheckCircle2 size={13} className="text-[var(--emerald)] shrink-0" />
          </div>
          <div className="font-display text-lg sm:text-2xl font-semibold mt-1.5 font-mono tabular-nums text-[var(--emerald)] truncate">
            <AnimatedCounter value={metrics.totalPaidDisplay} duration={1050} />
          </div>
          <div className="text-[11px] sm:text-xs text-[var(--muted)] mt-1 leading-snug">
            Verified withdrawals
          </div>
        </div>

        <div className="anim-card p-3 sm:p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] min-w-0">
          <div className="flex items-start justify-between gap-1 text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
            <span className="leading-tight">24h SLA On-Time</span>
            <ShieldCheck size={13} className="text-[var(--accent)] shrink-0" />
          </div>
          <div className="font-display text-lg sm:text-2xl font-semibold mt-1.5 font-mono tabular-nums text-[var(--text)] truncate">
            <AnimatedCounter value={metrics.slaRate} duration={950} />
          </div>
          <div className="text-[11px] sm:text-xs text-[var(--muted)] mt-1 leading-snug">
            UPI, IMPS &amp; NEFT
          </div>
        </div>
      </div>

      {/* Interactive Filter Controls */}
      <div className="mt-6 flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[var(--border)]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono uppercase tracking-wider text-[var(--muted-2)] mr-1">
            Account Size:
          </span>
          {ACCOUNT_SIZES.map((tier) => {
            const active = sizeFilter === tier;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => setSizeFilter(tier)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors border cursor-pointer ${
                  active
                    ? "bg-[var(--accent)] text-black border-[var(--accent)] font-semibold"
                    : "bg-[var(--bg-2)] text-[var(--muted)] border-[var(--border)] hover:border-[var(--border-hi)] hover:text-[var(--text)]"
                }`}
              >
                {tier}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-mono uppercase tracking-wider text-[var(--muted-2)] mr-1">
            Rail:
          </span>
          {PAYMENT_RAILS.map((rail) => {
            const active = railFilter === rail;
            return (
              <button
                key={rail}
                type="button"
                onClick={() => setRailFilter(rail)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors border cursor-pointer ${
                  active
                    ? "bg-[var(--text)] text-[var(--bg-0)] border-[var(--text)] font-semibold"
                    : "bg-[var(--bg-2)] text-[var(--muted)] border-[var(--border)] hover:border-[var(--border-hi)] hover:text-[var(--text)]"
                }`}
              >
                {rail}
              </button>
            );
          })}
        </div>
      </div>

      {isSampleMode && (
        <div className="mt-4 text-xs text-[var(--muted)] flex flex-wrap items-center justify-between gap-2">
          <span>
            Displaying illustrative ledger format until live UTR proofs are published from the Admin Trust settings.
          </span>
          <span className="font-mono text-[var(--muted-2)]">Sample Data Preview</span>
        </div>
      )}

      {/* Payout Cards (Right-to-Left Auto-Scroll Marquee or Filterable Grid) */}
      {visibleRows.length === 0 ? (
        <div className="mt-6 p-8 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] text-center">
          <p className="text-sm text-[var(--muted)]">
            {records.length === 0 ? (
              "No live payout proofs published yet."
            ) : (
              <>
                No payouts match{" "}
                <span className="font-mono text-[var(--text)]">
                  {sizeFilter} · {railFilter}
                </span>
                .
              </>
            )}
          </p>
          {records.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSizeFilter("All");
                setRailFilter("All");
              }}
              className="mt-3 text-xs font-mono text-[var(--accent)] hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : autoScroll ? (
        <div
          ref={marqueeRef}
          className={`payout-marquee-wrap ${marqueePaused ? "is-marquee-paused" : ""}`}
          data-testid="payout-proofs-marquee"
        >
          <div className="payout-marquee-track">
            {[0, 1].map((loopIdx) =>
              marqueeBase.map((item, idx) =>
                renderPayoutCard(
                  item,
                  `${loopIdx}-${idx}-${item.payout_id}`,
                  "payout-marquee-card",
                  loopIdx > 0,
                ),
              ),
            )}
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
          {visibleRows.map((item) => renderPayoutCard(item, item.payout_id))}
        </div>
      )}
    </section>
  );
}
