import { useEffect, useState } from "react";
import { Link } from "@/lib/router-compat";
import { api } from "../lib/api";
import { DEFAULT_PLANS } from "../lib/default-plans";
import { useSettings } from "../context/SettingsContext";
import { useAuth } from "../context/AuthContext";
import { Button } from "../components/ui/button";
import ChallengePicker from "../components/ChallengePicker";
import ClientReviews from "../components/ClientReviews";
import OurAwards from "../components/OurAwards";
import WeeklyHighestPayout from "../components/WeeklyHighestPayout";
import { SuccessStories } from "../components/TrustSection";
import PayoutSpeedTracker from "../components/PayoutSpeedTracker";
import CompanyVerificationCard from "../components/CompanyVerificationCard";
import {
  ProductCards,
  PlatformPreview,
  MonthlyLeaderboard,
  WhyChoose,
} from "../components/HomeSections";
import { HeroFX, Ticker } from "../components/HeroFX";
import HeroReviewBg from "../components/HeroReviewBg";
import AnimatedCounter from "../components/AnimatedCounter";
import { useReveal } from "../lib/useReveal";
import { useSEO } from "../lib/useSEO";
import { HOME_SEO_FAQS, HOME_SEO_METADATA } from "../lib/seo";
import {
  ArrowRight,
  ShieldCheck,
  Trophy,
  Wallet,
  Target,
  Headphones,
  ChevronDown,
  BookOpen,
} from "lucide-react";

/**
 * @param {{ initialPlans?: any[] | undefined, initialLeaderboard?: any[] | undefined, initialWeeklyPayouts?: any[] | undefined }} [props]
 */
export default function Home({
  initialPlans,
  initialLeaderboard,
  initialWeeklyPayouts,
} = {}) {
  const { settings, syncVersion } = useSettings();
  const { user } = useAuth();
  const [plans, setPlans] = useState(() =>
    Array.isArray(initialPlans) && initialPlans.length > 0 ? initialPlans : DEFAULT_PLANS,
  );
  useEffect(() => {
    let alive = true;
    const hasInitial = Array.isArray(initialPlans) && initialPlans.length > 0;
    if (hasInitial && typeof window !== "undefined") {
      try {
        window.localStorage.setItem("if_plans_cache_v1", JSON.stringify(initialPlans));
      } catch {
        // ignore storage errors
      }
      if (syncVersion === 0) return () => {
        alive = false;
      };
    }
    if (!hasInitial && typeof window !== "undefined") {
      try {
        const cached = window.localStorage.getItem("if_plans_cache_v1");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) setPlans(parsed);
        }
      } catch {
        // ignore storage errors
      }
    }
    api
      .get("/plans", {
        params: syncVersion > 0 ? { _refresh: syncVersion } : undefined,
      })
      .then((r) => {
        if (!alive) return;
        if (Array.isArray(r.data) && r.data.length > 0) {
          setPlans(r.data);
          try {
            window.localStorage.setItem("if_plans_cache_v1", JSON.stringify(r.data));
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [syncVersion, initialPlans]);
  const h = settings.hero || {};
  const hc = settings.home_copy || {};
  const trustLabels = settings.trust?.labels || {};
  const sections = settings.home_sections || {};
  const href = user ? "/challenges" : "/login?next=/challenges";
  const show = (name) => sections[name] !== false;
  const faqs = HOME_SEO_FAQS;
  const assurances =
    Array.isArray(h.assurances) && h.assurances.length >= 3
      ? h.assurances
      : ["Clear challenge rules", "One-time fee", "Trader support"];
  useSEO({
    title: HOME_SEO_METADATA.title,
    description: HOME_SEO_METADATA.description,
    path: HOME_SEO_METADATA.path,
  });
  useReveal([]);
  return (
    <div className="funded-home">
      <section className="home-hero">
        <HeroReviewBg />
        <HeroFX />
        <div className="container-xl home-hero-inner">
          <div className="home-eyebrow">
            <span className="home-status-dot" /> {h.chip}
          </div>
          <div className="home-brand-name">
            {h.brand_name || settings.brand?.name || "IndiFunded"} · Indian Prop Trading Firm for
            NIFTY &amp; BANK NIFTY Traders
          </div>
          <h1 className="font-display">
            Your Skills,
            <br />
            <span>Our Funds</span>
          </h1>
          <p className="home-hero-subtitle">
            Explore IndiFunded&apos;s trading challenges, Instant Funding, 1-Step and 2-Step
            programs designed for Indian stock market traders.
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-7">
            <Button asChild size="lg" className="home-primary-cta">
              <Link to="/challenges" data-testid="hero-cta-primary">
                {h.cta_primary || "Explore Challenges"} <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/how-it-works" data-testid="hero-cta-secondary">
                {h.cta_secondary || "How It Works"} <BookOpen />
              </Link>
            </Button>
          </div>
          <div className="home-assurances">
            <span>
              <ShieldCheck /> {assurances[0]}
            </span>
            <span>
              <Wallet /> {assurances[1]}
            </span>
            <span>
              <Headphones /> {assurances[2]}
            </span>
          </div>
          <div className="home-hero-stats">
            {(h.stats || []).map((stat, i) => (
              <div key={i} data-testid={`hero-stat-${i}`}>
                <strong className="font-display">
                  <AnimatedCounter value={stat.k} duration={950 + i * 120} />
                </strong>
                <span>{stat.v}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <Ticker />
      <section data-reveal="fade" className="home-band" aria-labelledby="seo-intro-heading">
        <div className="container-xl">
          <div className="max-w-4xl">
            <div className="home-eyebrow">Indian stock market prop firm</div>
            <h2 id="seo-intro-heading" className="font-display text-2xl sm:text-3xl md:text-4xl mt-3">
              Discover Indian Stock Market Prop Trading with IndiFunded
            </h2>
            <p className="text-[var(--muted)] mt-4 leading-relaxed text-sm sm:text-base">
              IndiFunded is a proprietary trading platform operated by BRVS Education Pvt Ltd in
              Surat, Gujarat, built specifically for Indian stock market traders who want INR
              accounts without risking personal savings. Whether you trade NIFTY and BANK NIFTY
              intraday option buying or seek streamlined index evaluations, you can choose between{" "}
              <Link to="/challenges?program=classic" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Classic Challenges
              </Link>
              ,{" "}
              <Link to="/challenges?program=instant" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Instant Funding India
              </Link>
              , and our{" "}
              <Link to="/challenges?program=one_step" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                1-Step Challenge
              </Link>{" "}
              as a simpler alternative to traditional 2-Step prop firm evaluations. Every drawdown
              limit, profit target, and trading-day requirement is published upfront on our{" "}
              <Link to="/rules" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Trading Rules
              </Link>{" "}
              page, while profit-sharing terms and verifiable payout records live on our{" "}
              <Link to="/payouts" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Payouts
              </Link>{" "}
              and{" "}
              <Link to="/verify-payout" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Verify Payout
              </Link>{" "}
              pages. Learn more about the company in the{" "}
              <Link to="/trust" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Trust Center
              </Link>
              ,{" "}
              <Link to="/about" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                About Us
              </Link>
              , or trading guides on the{" "}
              <Link to="/blog" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                IndiFunded Blog
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
      {show("payouts") && (
        <div data-reveal="zoom" className="home-proof-band">
          <WeeklyHighestPayout initialRows={initialWeeklyPayouts} />
        </div>
      )}
      {show("plans") && (
        <>
          <ProductCards plans={plans} href={href} />
          <ChallengePicker plans={plans} href={href} />
        </>
      )}
      {show("steps") && (
        <section data-reveal className="home-band">
          <div className="container-xl">
            <div className="home-section-heading">
              <div>
                <div className="home-eyebrow">{settings.steps?.eyebrow || "How it works"}</div>
                <h2 className="font-display">
                  {settings.steps.title_prefix}
                  <br />
                  {settings.steps.title_suffix}
                </h2>
                <p>
                  {settings.steps?.subtitle ||
                    "Choose your account. Read the rules. Make your next move."}
                </p>
              </div>
              <Button asChild variant="outline">
                <Link to="/how-it-works">
                  {settings.steps?.cta_label || "The full journey"} <ArrowRight />
                </Link>
              </Button>
            </div>
            <div className="home-steps">
              {(settings.steps.items || []).map((step, i) => {
                const Icon = [Target, ShieldCheck, Trophy][i] || Target;
                return (
                  <div
                    data-reveal="flip"
                    data-reveal-delay={String(Math.min(4, i + 1))}
                    className="home-step tx-morph"
                    key={i}
                  >
                    <div className="home-step-top">
                      <span>STEP {step.n}</span>
                      <Icon />
                    </div>
                    <h3 className="font-display">{step.t}</h3>
                    <p>{step.d}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
      <PlatformPreview />
      {show("payouts") && (
        <section data-reveal="wipe" className="home-band">
          <div className="container-xl">
            <div className="home-section-heading">
              <div>
                <div className="home-eyebrow">{hc.latest_payouts_eyebrow || "Latest payouts"}</div>
                <h2 className="font-display">
                  {hc.latest_payouts_heading || "Paid, and verifiable"}
                </h2>
                <p>
                  {hc.latest_payouts_subtitle ||
                    "Each published payout can be checked with its Payout ID."}
                </p>
              </div>
              <Button asChild variant="outline">
                <Link to="/verify-payout">
                  {hc.latest_payouts_cta || "Verify a payout"} <ArrowRight />
                </Link>
              </Button>
            </div>
            <PayoutSpeedTracker
              autoScroll
              showHeader={false}
              initialWeeklyRows={initialWeeklyPayouts}
            />
          </div>
        </section>
      )}
      <MonthlyLeaderboard initialRows={initialLeaderboard} />
      {show("success_stories") &&
        show("trust") &&
        settings.trust?.stories_enabled !== false &&
        (settings.trust?.stories || []).some((x) => x?.enabled !== false && x?.name) && (
          <section data-reveal="slide-left" className="home-band">
            <div className="container-xl">
              <div className="home-section-heading">
                <div>
                  <div className="home-eyebrow">
                    {trustLabels.home_eyebrow || "Verified & registered"}
                  </div>
                  <h2 className="font-display">
                    {trustLabels.stories_heading || "Trader success stories"}
                  </h2>
                </div>
              </div>
              <SuccessStories stories={settings.trust?.stories} labels={trustLabels} />
            </div>
          </section>
        )}
      {show("awards") && <OurAwards />}
      {show("reviews") && <ClientReviews />}
      {show("benefits") && <WhyChoose />}
      {show("faq") && (
        <section data-reveal className="home-band">
          <div className="container-xl home-faq-layout">
            <div>
              <div className="home-eyebrow">{hc.faq_eyebrow || "The details matter"}</div>
              <h2 className="font-display">
                {hc.faq_heading_line1 || "Questions?"}
                <br />
                {hc.faq_heading_line2 || "Let's clear them up."}
              </h2>
              <Button asChild variant="link" className="px-0 mt-4">
                <Link to="/faq">
                  {hc.faq_cta || "All questions"} <ArrowRight />
                </Link>
              </Button>
            </div>
            <div data-reveal data-stagger>
              {faqs.map((faq, i) => (
                <details className="home-faq" key={i}>
                  <summary>
                    {faq.q}
                    <ChevronDown size={18} />
                  </summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}
      <section data-reveal="3d" className="home-closing">
        <div className="container-xl parallax-layer" data-parallax="0.06">
          <div className="home-eyebrow">{hc.closing_eyebrow || "Your next move"}</div>
          <h2 className="font-display">
            {hc.closing_title_prefix || "Start your"}
            <br />
            <span>{hc.closing_title_highlight || "IndiFunded"}</span>{" "}
            {hc.closing_title_suffix || "challenge."}
          </h2>
          <Button asChild size="lg" className="home-primary-cta mt-7 tx-morph">
            <Link to={href}>
              {hc.closing_cta || "Choose your challenge"} <ArrowRight />
            </Link>
          </Button>
          <p>{hc.closing_subtitle || "Read the rules. Find your plan. Trade with purpose."}</p>
        </div>
      </section>
      {show("trust") && (
        <section data-reveal="fade" className="home-band home-company-band" aria-labelledby="company-heading">
          <div className="container-xl">
            <div className="home-section-heading">
              <div>
                <div className="home-eyebrow">
                  {trustLabels.company_band_eyebrow || "Company & transparency"}
                </div>
                <h2 id="company-heading" className="font-display">
                  {trustLabels.company_band_heading || "Who you are trading with"}
                </h2>
              </div>
              <Button asChild variant="outline">
                <Link to="/trust">
                  {trustLabels.trust_center_cta || "Trust center"} <ArrowRight />
                </Link>
              </Button>
            </div>
            <CompanyVerificationCard compact />
          </div>
        </section>
      )}
      <section data-reveal="fade" className="home-band" aria-labelledby="footer-seo-heading">
        <div className="container-xl">
          <div className="max-w-4xl">
            <h2 id="footer-seo-heading" className="font-display text-xl sm:text-2xl">
              Indian Prop Trading for NIFTY and BANK NIFTY Traders
            </h2>
            <p className="text-[var(--muted)] mt-3 text-sm leading-relaxed">
              As a dedicated prop trading firm in India, IndiFunded focuses on clear INR-based
              funding tracks tailored to active index and stock market traders. Compare our{" "}
              <Link to="/challenges" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                prop firm challenges in India
              </Link>
              , including{" "}
              <Link to="/challenges?program=instant" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Instant Funding accounts
              </Link>{" "}
              and the{" "}
              <Link to="/challenges?program=one_step" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                1-Step funding program
              </Link>
              , before choosing a plan that fits your strategy and risk tolerance. Review all
              published trading conditions on our{" "}
              <Link to="/rules" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Rules page
              </Link>
              , explore common questions in the{" "}
              <Link to="/faq" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                FAQ
              </Link>
              , inspect withdrawal information on{" "}
              <Link to="/payouts" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Payouts
              </Link>
              , and read practical risk-management articles on our{" "}
              <Link to="/blog" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Blog
              </Link>
              . Operated by BRVS Education Pvt Ltd (Surat, Gujarat), IndiFunded publishes its
              company details transparently in the{" "}
              <Link to="/trust" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                Trust Center
              </Link>{" "}
              and{" "}
              <Link to="/about" className="text-[var(--text)] underline decoration-[var(--border-hi)] underline-offset-4 hover:text-[var(--emerald)]">
                About page
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
