import { useEffect, useMemo, useState } from "react";
import { Link } from "@/lib/router-compat";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { api, formatINR } from "../lib/api";
import { useSettings } from "../context/SettingsContext";
import {
  DEFAULT_FUNDING_PRODUCTS,
  normalizeConsistencyRulePct,
  normalizeFundingProductsConfig,
} from "../lib/funding-products";

const TRACKS = {
  one_step: {
    id: "one_step",
    label: "1-Step Challenge",
    targetPct: 10,
    dailyDdPct: 3,
    maxDdPct: 6,
    bufferPct: 0,
    minDays: 3,
    defaultSplit: 80,
    consistencyCapPct: 45,
    note: "10% profit target · 3% daily loss · 6% max overall loss · min 3 trading days · 80% split.",
  },
  two_step: {
    id: "two_step",
    label: "2-Step Challenge",
    targetPct: 8,
    dailyDdPct: 5,
    maxDdPct: 10,
    bufferPct: 0,
    minDays: 3,
    defaultSplit: 90,
    consistencyCapPct: 100,
    note: "Phase 1: 8% target (Phase 2: 5%) · 5% max daily loss · 10% max drawdown · min 3 trading days · up to 90% split.",
  },
  instant: {
    id: "instant",
    label: "Instant Funding",
    targetPct: 0,
    dailyDdPct: 3,
    maxDdPct: 6,
    bufferPct: 3,
    minDays: 3,
    defaultSplit: 80,
    consistencyCapPct: 40,
    note: "No evaluation phase · 3% daily loss · 6% max drawdown · 3% safety buffer before first withdrawal · 80%–90% split.",
  },
  classic_funded: {
    id: "classic_funded",
    label: "Classic Funded",
    targetPct: 0,
    dailyDdPct: 0,
    maxDdPct: 20,
    bufferPct: 0,
    minDays: 1,
    defaultSplit: 70,
    consistencyCapPct: 100,
    note: "Real funded account · 20% maximum drawdown · no minimum or maximum profit cap · 70% trader profit split.",
  },
};

const ACCOUNT_SIZES = [100000, 250000, 500000, 1000000];

const SCENARIOS = [
  {
    id: "steady",
    label: "Steady Winner",
    ratios: [0.024, 0.028, -0.008, 0.031, 0.03],
  },
  {
    id: "spike",
    label: "Big Single Day",
    ratios: [0.085, 0.008, 0.009, 0.004],
  },
  {
    id: "daily_breach",
    label: "Daily Loss Test",
    ratios: [0.015, -0.035, 0.02],
  },
  {
    id: "drawdown_breach",
    label: "Max Drawdown Test",
    ratios: [-0.022, -0.024, -0.02],
  },
];

function buildDaysFromRatios(size, ratios) {
  return ratios.map((r, i) => ({
    id: `day-${i + 1}-${Math.round(r * 10000)}`,
    pnl: Math.round((size * r) / 100) * 100,
  }));
}

export default function DrawdownSimulator() {
  const { settings, syncVersion } = useSettings();
  const [fpConfig, setFpConfig] = useState(() =>
    normalizeFundingProductsConfig(DEFAULT_FUNDING_PRODUCTS),
  );
  useEffect(() => {
    let alive = true;
    api
      .get("/funding-products")
      .then((r) => {
        if (alive && r.data)
          setFpConfig(normalizeFundingProductsConfig(r.data));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [syncVersion]);

  const [trackId, setTrackId] = useState("one_step");
  const [accountSize, setAccountSize] = useState(500000);
  const [payoutCycle, setPayoutCycle] = useState("biweekly"); // biweekly (80%) | monthly (90%)
  const [days, setDays] = useState(() =>
    buildDaysFromRatios(500000, SCENARIOS[0].ratios),
  );

  const track = useMemo(() => {
    const base = TRACKS[trackId];
    if (trackId === "one_step") {
      return {
        ...base,
        targetPct: Number(
          fpConfig.one_step?.profit_target_pct ?? base.targetPct,
        ),
        dailyDdPct: Number(
          fpConfig.one_step?.daily_loss_limit_pct ?? base.dailyDdPct,
        ),
        maxDdPct: Number(
          fpConfig.one_step?.overall_loss_limit_pct ?? base.maxDdPct,
        ),
        minDays: Number(fpConfig.one_step?.min_trading_days ?? base.minDays),
        defaultSplit: Number(
          fpConfig.one_step?.profit_split ?? base.defaultSplit,
        ),
        consistencyCapPct: normalizeConsistencyRulePct(
          fpConfig.one_step?.consistency_rule_pct,
          100,
        ),
      };
    }
    if (trackId === "two_step") {
      return {
        ...base,
        targetPct: Number(
          fpConfig.two_step?.phase1_profit_target_pct ?? base.targetPct,
        ),
        dailyDdPct: Number(
          fpConfig.two_step?.daily_loss_limit_pct ?? base.dailyDdPct,
        ),
        maxDdPct: Number(
          fpConfig.two_step?.overall_loss_limit_pct ?? base.maxDdPct,
        ),
        minDays: Number(fpConfig.two_step?.min_trading_days ?? base.minDays),
        defaultSplit: Number(
          fpConfig.two_step?.profit_split ?? base.defaultSplit,
        ),
        consistencyCapPct: normalizeConsistencyRulePct(
          fpConfig.two_step?.consistency_rule_pct,
          100,
        ),
      };
    }
    if (trackId === "instant") {
      return {
        ...base,
        dailyDdPct: Number(
          fpConfig.instant_funding?.daily_loss_limit_pct ?? base.dailyDdPct,
        ),
        maxDdPct: Number(
          fpConfig.instant_funding?.trailing_drawdown_pct ?? base.maxDdPct,
        ),
        bufferPct: Number(
          fpConfig.instant_funding?.buffer_pct ?? base.bufferPct,
        ),
        consistencyCapPct: normalizeConsistencyRulePct(
          fpConfig.instant_funding?.consistency_rule_pct,
          100,
        ),
      };
    }
    return {
      ...base,
      maxDdPct: Number(
        settings.evaluation_risk?.max_loss_limit ?? base.maxDdPct,
      ),
      defaultSplit: Number(
        settings.evaluation_risk?.profit_split ?? base.defaultSplit,
      ),
      consistencyCapPct: normalizeConsistencyRulePct(
        settings.evaluation_risk?.consistency_rule_pct,
        100,
      ),
    };
  }, [fpConfig, settings.evaluation_risk, trackId]);

  const profitSplit =
    trackId === "instant"
      ? payoutCycle === "monthly"
        ? Number(
            fpConfig.instant_funding?.payout_cycles?.monthly?.profit_split ??
              90,
          )
        : Number(
            fpConfig.instant_funding?.payout_cycles?.biweekly?.profit_split ??
              80,
          )
      : track.defaultSplit;

  const handleSizeChange = (nextSize) => {
    const scale = accountSize > 0 ? nextSize / accountSize : 1;
    setAccountSize(nextSize);
    setDays((prev) =>
      prev.map((d) => ({
        ...d,
        pnl: Math.round((d.pnl * scale) / 100) * 100,
      })),
    );
  };

  const applyScenario = (scenario) => {
    setDays(buildDaysFromRatios(accountSize, scenario.ratios));
  };

  const updateDayPnl = (id, rawVal) => {
    const cleaned = String(rawVal).replace(/[^0-9-]/g, "");
    const parsed =
      cleaned === "" || cleaned === "-" ? 0 : Number.parseInt(cleaned, 10);
    setDays((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, pnl: Number.isFinite(parsed) ? parsed : 0 } : d,
      ),
    );
  };

  const addDay = () => {
    if (days.length >= 15) return;
    setDays((prev) => [
      ...prev,
      {
        id: `day-${Date.now()}-${prev.length + 1}`,
        pnl: Math.round(accountSize * 0.015),
      },
    ]);
  };

  const removeDay = (id) => {
    if (days.length <= 1) return;
    setDays((prev) => prev.filter((d) => d.id !== id));
  };

  const sim = useMemo(() => {
    const dailyLimit =
      track.dailyDdPct > 0
        ? Math.round((accountSize * track.dailyDdPct) / 100)
        : 0;
    const maxDdLimit = Math.round((accountSize * track.maxDdPct) / 100);
    const targetAmount =
      track.targetPct > 0
        ? Math.round((accountSize * track.targetPct) / 100)
        : 0;
    const bufferAmount =
      track.bufferPct > 0
        ? Math.round((accountSize * track.bufferPct) / 100)
        : 0;

    let equity = accountSize;
    let peakEquity = accountSize;
    let lowestEquity = accountSize;
    let maxObservedDd = 0;
    let worstDailyLoss = 0;
    let bestDailyProfit = 0;
    let dailyBreachDay = null;
    let maxDdBreachDay = null;

    const curve = days.map((d, idx) => {
      const startOfDay = equity;
      const pnl = Number(d.pnl) || 0;
      equity += pnl;
      if (equity > peakEquity) peakEquity = equity;
      if (equity < lowestEquity) lowestEquity = equity;

      const dayLoss = pnl < 0 ? Math.abs(pnl) : 0;
      if (dayLoss > worstDailyLoss) worstDailyLoss = dayLoss;
      if (pnl > bestDailyProfit) bestDailyProfit = pnl;

      const ddFromInitial = Math.max(0, accountSize - equity);
      if (ddFromInitial > maxObservedDd) maxObservedDd = ddFromInitial;

      if (dailyLimit > 0 && dayLoss > dailyLimit && dailyBreachDay === null) {
        dailyBreachDay = idx + 1;
      }
      if (ddFromInitial > maxDdLimit && maxDdBreachDay === null) {
        maxDdBreachDay = idx + 1;
      }

      return {
        day: idx + 1,
        pnl,
        startOfDay,
        endOfDay: equity,
      };
    });

    const netProfit = equity - accountSize;
    const activeDays = days.filter((d) => Number(d.pnl) !== 0).length;
    const dailyBreached = dailyBreachDay !== null;
    const maxDdBreached = maxDdBreachDay !== null;
    const anyBreached = dailyBreached || maxDdBreached;

    const dailyUsedPct =
      dailyLimit > 0 ? Math.min(100, (worstDailyLoss / dailyLimit) * 100) : 0;
    const maxDdUsedPct =
      maxDdLimit > 0 ? Math.min(100, (maxObservedDd / maxDdLimit) * 100) : 0;

    const targetMet = targetAmount === 0 || netProfit >= targetAmount;
    const minDaysMet = activeDays >= track.minDays;

    const bestDaySharePct =
      netProfit > 0 && bestDailyProfit > 0
        ? Math.round((bestDailyProfit / netProfit) * 100)
        : 0;
    const consistencyFlag =
      track.consistencyCapPct < 100 &&
      netProfit > 0 &&
      bestDaySharePct > track.consistencyCapPct;

    const withdrawableGross = anyBreached
      ? 0
      : Math.max(0, netProfit - bufferAmount);
    const traderPayout = Math.round((withdrawableGross * profitSplit) / 100);

    const eligible =
      !anyBreached &&
      minDaysMet &&
      targetMet &&
      !consistencyFlag &&
      withdrawableGross > 0;

    let verdictTitle = "Keep trading toward target";
    let verdictDetail = "";
    if (dailyBreached) {
      verdictTitle = `Daily loss limit breached on Day ${dailyBreachDay}`;
      verdictDetail = `Day ${dailyBreachDay} loss exceeded the ${track.dailyDdPct}% (${formatINR(dailyLimit)}) daily cap.`;
    } else if (maxDdBreached) {
      verdictTitle = `Max drawdown breached on Day ${maxDdBreachDay}`;
      verdictDetail = `Account equity dropped below the ${formatINR(accountSize - maxDdLimit)} floor (${track.maxDdPct}% max loss).`;
    } else if (consistencyFlag) {
      verdictTitle = "Consistency check review needed";
      verdictDetail = `Your single best day represents ${bestDaySharePct}% of total profit (recommended ≤ ${track.consistencyCapPct}%). Add steady winning days to smooth out returns.`;
    } else if (!minDaysMet) {
      verdictTitle = `Need ${track.minDays - activeDays} more active trading day${track.minDays - activeDays === 1 ? "" : "s"}`;
      verdictDetail = `You have ${activeDays} of ${track.minDays} minimum trading days completed.`;
    } else if (!targetMet) {
      verdictTitle = `${formatINR(Math.max(0, targetAmount - netProfit))} left to pass target`;
      verdictDetail = `Your risk limits are intact. Reach ${formatINR(targetAmount)} net profit (${track.targetPct}%) to unlock your funded account.`;
    } else if (bufferAmount > 0 && withdrawableGross <= 0) {
      verdictTitle = `${formatINR(Math.max(0, bufferAmount - Math.max(0, netProfit)))} more to complete 3% buffer`;
      verdictDetail = `Instant Funding keeps the first ${formatINR(bufferAmount)} (3%) as a permanent safety buffer. Every rupee above it is withdrawable.`;
    } else if (eligible) {
      verdictTitle =
        trackId === "one_step"
          ? "Evaluation passed — ready for funded payout"
          : "Eligible for 24-hour payout";
      verdictDetail = `All risk checks passed with zero rule violations. Estimated trader share at ${profitSplit}% split: ${formatINR(traderPayout)}.`;
    } else {
      verdictTitle = "Add profitable days to estimate payout";
      verdictDetail = "No risk rules breached so far.";
    }

    const maxBarAbs = Math.max(
      1,
      ...curve.map((c) => Math.abs(c.pnl)),
      dailyLimit || maxDdLimit * 0.25,
    );

    return {
      dailyLimit,
      maxDdLimit,
      targetAmount,
      bufferAmount,
      equity,
      netProfit,
      activeDays,
      worstDailyLoss,
      maxObservedDd,
      dailyBreached,
      maxDdBreached,
      anyBreached,
      dailyUsedPct,
      maxDdUsedPct,
      targetMet,
      minDaysMet,
      bestDaySharePct,
      consistencyFlag,
      withdrawableGross,
      traderPayout,
      eligible,
      verdictTitle,
      verdictDetail,
      curve,
      maxBarAbs,
    };
  }, [accountSize, days, profitSplit, track, trackId]);

  const statusTone = sim.anyBreached
    ? "text-[var(--rose)] border-[var(--rose)]/35 bg-[rgba(255,85,116,0.08)]"
    : sim.eligible
      ? "text-[var(--emerald)] border-[var(--emerald)]/35 bg-[rgba(41,211,154,0.08)]"
      : "text-amber-300 border-amber-400/30 bg-amber-400/5";

  return (
    <section
      id="drawdown-simulator"
      data-reveal="fade"
      className="scroll-mt-24"
      data-testid="drawdown-simulator"
    >
      <div className="rounded-2xl border border-[var(--border-hi)] bg-[var(--bg-1)] p-6 md:p-8 lg:p-10 space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--border)] pb-6">
          <div className="max-w-2xl">
            <div className="text-xs font-medium text-[var(--emerald)] tracking-wide">
              No Hidden Rules · Interactive Rule Verifier
            </div>
            <h2 className="font-display text-2xl sm:text-3xl md:text-4xl mt-1.5 text-balance">
              Test Drawdown, Consistency &amp; Payout Before You Buy
            </h2>
            <p className="text-sm text-[var(--muted)] mt-2.5 leading-relaxed">
              Enter your own sample daily profits and losses below to see the
              exact daily loss cap, overall drawdown floor, consistency check,
              and rupee payout math with zero guesswork.
            </p>
          </div>
          <button
            type="button"
            onClick={() => applyScenario(SCENARIOS[0])}
            className="inline-flex items-center gap-2 self-start lg:self-auto px-4 py-2 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-2)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-hi)] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw size={14} /> Reset Example
          </button>
        </div>

        {/* Controls row: Track + Account Size + Cycle */}
        <div className="grid md:grid-cols-12 gap-5 items-end">
          <div className="md:col-span-5 space-y-2">
            <label className="text-xs font-medium text-[var(--muted)] block">
              Funding Track
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-2)] border border-[var(--border)]">
              {Object.values(TRACKS).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTrackId(t.id)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap truncate ${
                    trackId === t.id
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-5 space-y-2">
            <label className="text-xs font-medium text-[var(--muted)] block">
              Account Capital
            </label>
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[var(--bg-2)] border border-[var(--border)]">
              {ACCOUNT_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => handleSizeChange(sz)}
                  className={`px-2 py-2 rounded-lg text-xs font-mono tabular-nums font-medium transition-colors whitespace-nowrap ${
                    accountSize === sz
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  ₹{sz / 100000}L
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-2 space-y-2">
            <label className="text-xs font-medium text-[var(--muted)] block">
              Profit Split
            </label>
            {trackId === "instant" ? (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-2)] border border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setPayoutCycle("biweekly")}
                  className={`py-2 rounded-lg text-xs font-mono font-medium transition-colors ${
                    payoutCycle === "biweekly"
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  80%
                </button>
                <button
                  type="button"
                  onClick={() => setPayoutCycle("monthly")}
                  className={`py-2 rounded-lg text-xs font-mono font-medium transition-colors ${
                    payoutCycle === "monthly"
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--muted)] hover:text-[var(--text)]"
                  }`}
                >
                  90%
                </button>
              </div>
            ) : (
              <div className="h-[38px] px-3 rounded-xl bg-[var(--bg-2)] border border-[var(--border)] flex items-center justify-center font-mono tabular-nums text-sm font-semibold text-[var(--emerald)]">
                {profitSplit}% Trader
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-[var(--muted-2)] -mt-4">{track.note}</p>

        {/* Main 2-column Simulator Split */}
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          {/* Left: Daily P&L Editor */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-[var(--text)]">
                Sample Daily Profits / Losses (₹)
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {SCENARIOS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => applyScenario(sc)}
                    className="px-2.5 py-1 rounded-md border border-[var(--border)] bg-[var(--bg-2)] text-[11px] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--border-hi)] transition-colors whitespace-nowrap"
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              {days.map((d, idx) => {
                const pnl = Number(d.pnl) || 0;
                const isDayBreach =
                  sim.dailyLimit > 0 &&
                  pnl < 0 &&
                  Math.abs(pnl) > sim.dailyLimit;
                const barWidth = Math.min(
                  100,
                  Math.round((Math.abs(pnl) / sim.maxBarAbs) * 100),
                );
                return (
                  <div
                    key={d.id}
                    className="grid grid-cols-12 items-center gap-3 py-2.5 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--bg-2)]"
                  >
                    <div className="col-span-3 sm:col-span-2 text-xs font-mono text-[var(--muted)]">
                      Day {idx + 1}
                    </div>
                    <div className="col-span-5 sm:col-span-4">
                      <input
                        type="number"
                        step={500}
                        aria-label={`Day ${idx + 1} profit or loss in INR`}
                        value={d.pnl}
                        onChange={(e) => updateDayPnl(d.id, e.target.value)}
                        className={`w-full rounded-lg border bg-[var(--bg-1)] px-2.5 py-1.5 text-sm font-mono tabular-nums focus:outline-none focus:border-[var(--accent-hi)] ${
                          pnl >= 0
                            ? "text-[var(--emerald)] border-[var(--border-hi)]"
                            : "text-[var(--rose)] border-[var(--rose)]/40"
                        }`}
                      />
                    </div>
                    <div className="hidden sm:flex sm:col-span-5 items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-[var(--bg-1)] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            pnl >= 0
                              ? "bg-[var(--emerald)]"
                              : "bg-[var(--rose)]"
                          }`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-[var(--muted-2)] w-12 text-right">
                        {pnl >= 0 ? "+" : ""}
                        {((pnl / accountSize) * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="col-span-4 sm:col-span-1 flex items-center justify-end gap-1.5">
                      {isDayBreach && (
                        <span className="text-[10px] font-mono text-[var(--rose)] sm:hidden">
                          Breach
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeDay(d.id)}
                        disabled={days.length <= 1}
                        aria-label={`Remove day ${idx + 1}`}
                        className="p-1.5 rounded-lg text-[var(--muted-2)] hover:text-[var(--rose)] hover:bg-[var(--bg-1)] disabled:opacity-30 transition-colors"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={addDay}
                disabled={days.length >= 15}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-2)] text-xs font-medium text-[var(--text)] hover:border-[var(--accent-hi)] disabled:opacity-40 transition-colors"
              >
                <Plus size={14} /> Add Trading Day
              </button>
              <div className="text-xs text-[var(--muted)] font-mono tabular-nums">
                End Equity:{" "}
                <strong className="text-[var(--text)]">
                  {formatINR(sim.equity)}
                </strong>
              </div>
            </div>
          </div>

          {/* Right: Live Rule Checks & Payout Result */}
          <div className="lg:col-span-6 space-y-5">
            {/* Verdict Banner */}
            <div
              className={`rounded-xl border p-4 flex items-start gap-3 ${statusTone}`}
            >
              {sim.anyBreached ? (
                <XCircle size={20} className="shrink-0 mt-0.5" />
              ) : sim.eligible ? (
                <CheckCircle2 size={20} className="shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle size={20} className="shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="text-sm font-semibold">{sim.verdictTitle}</div>
                <p className="text-xs opacity-90 mt-1 leading-relaxed">
                  {sim.verdictDetail}
                </p>
              </div>
            </div>

            {/* 4 Transparent Rule Meters */}
            <div className="grid sm:grid-cols-2 gap-4">
              {/* Daily Loss */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--muted)]">Daily Loss Limit</span>
                  <span
                    className={`font-medium ${
                      sim.dailyBreached
                        ? "text-[var(--rose)]"
                        : sim.dailyUsedPct >= 75
                          ? "text-amber-300"
                          : "text-[var(--emerald)]"
                    }`}
                  >
                    {sim.dailyLimit === 0
                      ? "No Daily Cap"
                      : sim.dailyBreached
                        ? "Breached"
                        : sim.dailyUsedPct >= 75
                          ? "Near Limit"
                          : "Safe"}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-lg font-semibold text-[var(--text)]">
                  {formatINR(sim.worstDailyLoss)}
                  <span className="text-xs font-normal text-[var(--muted-2)]">
                    {" "}
                    / {sim.dailyLimit > 0 ? formatINR(sim.dailyLimit) : "None"}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-1)] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      sim.dailyBreached
                        ? "bg-[var(--rose)]"
                        : sim.dailyUsedPct >= 75
                          ? "bg-amber-400"
                          : "bg-[var(--emerald)]"
                    }`}
                    style={{ width: `${sim.dailyUsedPct}%` }}
                  />
                </div>
                <div className="text-[11px] text-[var(--muted-2)] font-mono tabular-nums">
                  {sim.dailyLimit > 0
                    ? `Cushion left: ${formatINR(Math.max(0, sim.dailyLimit - sim.worstDailyLoss))}`
                    : "Classic funded enforces 20% overall DD only"}
                </div>
              </div>

              {/* Max Drawdown */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--muted)]">
                    Max Drawdown ({track.maxDdPct}%)
                  </span>
                  <span
                    className={`font-medium ${
                      sim.maxDdBreached
                        ? "text-[var(--rose)]"
                        : sim.maxDdUsedPct >= 75
                          ? "text-amber-300"
                          : "text-[var(--emerald)]"
                    }`}
                  >
                    {sim.maxDdBreached
                      ? "Breached"
                      : sim.maxDdUsedPct >= 75
                        ? "Near Floor"
                        : "Safe"}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-lg font-semibold text-[var(--text)]">
                  {formatINR(sim.maxObservedDd)}
                  <span className="text-xs font-normal text-[var(--muted-2)]">
                    {" "}
                    / {formatINR(sim.maxDdLimit)}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[var(--bg-1)] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      sim.maxDdBreached
                        ? "bg-[var(--rose)]"
                        : sim.maxDdUsedPct >= 75
                          ? "bg-amber-400"
                          : "bg-[var(--emerald)]"
                    }`}
                    style={{ width: `${sim.maxDdUsedPct}%` }}
                  />
                </div>
                <div className="text-[11px] text-[var(--muted-2)] font-mono tabular-nums">
                  Account floor: {formatINR(accountSize - sim.maxDdLimit)}
                </div>
              </div>

              {/* Consistency & Target */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--muted)]">Consistency Check</span>
                  <span
                    className={`font-medium ${
                      sim.consistencyFlag
                        ? "text-amber-300"
                        : "text-[var(--emerald)]"
                    }`}
                  >
                    {sim.consistencyFlag ? "Concentrated" : "Balanced"}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-lg font-semibold text-[var(--text)]">
                  {sim.bestDaySharePct}%
                  <span className="text-xs font-normal text-[var(--muted-2)]">
                    {" "}
                    best-day share
                    {track.consistencyCapPct < 100
                      ? ` (max ${track.consistencyCapPct}%)`
                      : " (no cap)"}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--muted-2)]">
                  Active days: {sim.activeDays}/{track.minDays} min · Net
                  P&amp;L:{" "}
                  <span
                    className={`font-mono ${
                      sim.netProfit >= 0
                        ? "text-[var(--emerald)]"
                        : "text-[var(--rose)]"
                    }`}
                  >
                    {sim.netProfit >= 0 ? "+" : ""}
                    {formatINR(sim.netProfit)}
                  </span>
                </div>
              </div>

              {/* Estimated Payout */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--muted)]">
                    Your Take-Home ({profitSplit}%)
                  </span>
                  <span
                    className={`font-medium ${
                      sim.eligible
                        ? "text-[var(--emerald)]"
                        : "text-[var(--muted-2)]"
                    }`}
                  >
                    {sim.eligible ? "Eligible" : "Pending"}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-2xl font-bold text-[var(--emerald)]">
                  {formatINR(sim.traderPayout)}
                </div>
                <div className="text-[11px] text-[var(--muted-2)]">
                  {sim.bufferAmount > 0
                    ? `After ${formatINR(sim.bufferAmount)} safety buffer · 24h UPI/IMPS`
                    : "Zero hidden withdrawal fees · 24h UPI/IMPS"}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--border)]">
              <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                <ShieldCheck
                  size={15}
                  className="text-[var(--emerald)] shrink-0"
                />
                <span>
                  Every rule above matches our published Funded Trader
                  Agreement.
                </span>
              </div>
              <Link
                to="/challenges"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--emerald)] hover:underline whitespace-nowrap"
              >
                Pick a funded plan <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
