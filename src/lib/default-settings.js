export const DEFAULT_SETTINGS = {
  brand: {
    name: "IndiFunded",
    logo_url: "/logo.jpg",
    tagline: "India's 1st prop trading firm.",
  },
  contact: {
    email: "support@indifunded.com",
    phone: "+91 78019 20564",
    whatsapp: "+91 78019 20564",
    upi_id: "indifunded@upi",
    company: "BRVS Education Pvt Ltd",
    address: "Unique Square, Causeway, Katargam, Surat, Gujarat, India",
    office: "Unique Square, Causeway, Katargam, Surat",
  },
  social: {
    instagram: "https://www.instagram.com/indifunded?igsh=MXR6bWJhZHV5ZWgwcA==",
    youtube: "https://youtube.com/@indifunded?si=D3AWNCyccOLEp85E",
    twitter: "https://x.com/indifunded",
    facebook: "https://www.facebook.com/share/17bwvWUub7/",
    whatsapp_link: "https://wa.me/917801920564",
  },
  announcement: {
    enabled: false,
    text: "🎉 30% OFF on all challenge plans — limited time",
    link: "/challenges",
    cta: "Grab Now",
  },
  widgets: {
    sticky_cta: {
      enabled: false,
      label: "Start Challenge",
      link: "/challenges",
    },
    whatsapp: { enabled: false, link: "" },
    scroll_progress: { enabled: true },
    bg_3d: { enabled: true },
    chart_feed: {
      enabled: true,
      tick_interval_ms: 150,
      fallback_last3_digits: true,
      reconcile_on_api: true,
    },
    fx: {
      cursor_glow: true,
      tilt_3d: true,
      kinetic_motion: true,
    },
  },
  hero: {
    chip: "India's 1st Prop Trading Firm",
    brand_name: "IndiFunded",
    title_before: "Your Skills,",
    title_highlight: "Our Funds",
    title_after: "",
    subtitle:
      "Explore IndiFunded's trading challenges, Instant Funding, 1-Step and 2-Step programs designed for Indian stock market traders.",
    cta_primary: "Start Challenge",
    cta_secondary: "How It Works",
    assurances: ["Clear rules", "One-time fee", "Fast payouts"],
    stats: [
      { k: "Up to 90%", v: "Profit Split" },
      { k: "₹10L", v: "Max Account" },
      { k: "24h", v: "Payouts" },
      { k: "2 Tracks", v: "Challenge / Instant" },
    ],
  },
  ratings: {
    enabled: true,
    heading: "Rated by traders",
    subtitle: "Verified reviews across the top prop-firm review platforms.",
    items: [
      {
        platform: "Trustpilot",
        rating: 4.3,
        out_of: 5,
        reviews: 1287,
        color: "#00b67a",
        url: "https://www.trustpilot.com",
      },
      {
        platform: "PropFirmMatch",
        rating: 4.1,
        out_of: 5,
        reviews: 642,
        color: "#f59e0b",
        url: "https://propfirmmatch.com",
      },
    ],
  },
  steps: {
    eyebrow: "How it works",
    title_prefix: "3 steps to become an",
    title_suffix: "IndiFunded trader",
    subtitle: "Pick a track. Follow clear risk limits. Get funded.",
    cta_label: "Full journey",
    items: [
      {
        n: "01",
        t: "Pick Your Track",
        d: "Choose IndiFunded Challenges or Instant / 1-Step and start right away.",
      },
      {
        n: "02",
        t: "Pass or Trade Live",
        d: "Hit your target cleanly or start funded immediately with Instant Funding.",
      },
      {
        n: "03",
        t: "Withdraw Profits",
        d: "Keep up to 90% of your profits — UPI/IMPS payouts processed in 24 hours.",
      },
    ],
  },
  how_it_works: {
    enabled: true,
    chip: "How it works",
    title: "From challenge to funded trader in four steps",
    subtitle:
      "Buy a challenge, prove your skill, get funded and withdraw your profit share.",
    cta_primary: "See challenges",
    cta_secondary: "Trading rules",
    section_chip: "How It Works",
    section_title: "Four simple steps to funded trading",
    section_subtitle:
      "No hidden hoops. Just discipline, strategy, and payouts.",
    items: [
      {
        t: "Purchase Challenge",
        d: "Pick a plan and pay via UPI. Virtual funds are credited immediately to your dashboard.",
        i: "ShoppingCart",
      },
      {
        t: "Rules & Onboarding Call",
        d: "Our representative contacts you by phone to walk through all rules and guidelines.",
        i: "Target",
      },
      {
        t: "Pass the Challenge",
        d: "Follow all specified rules and hit your profit target on the virtual evaluation account.",
        i: "TrendingUp",
      },
      {
        t: "Same-Day Funded & 24h Payouts",
        d: "Receive your real funded account on the same day you pass and request payouts within 24 hours.",
        i: "Wallet",
      },
    ],
    process_heading: "Challenge to Funded Account Process",
    process_paragraphs: [
      "As soon as you purchase a challenge, virtual funds will be credited to your dashboard to begin your challenge.",
      "After the purchase, a representative from our company will contact you by phone to explain the rules and guidelines. All rules will remain available on our official website for your reference.",
      "You must follow all the specified rules and successfully complete the challenge.",
      "Once you pass the challenge, you will receive your real funded account on the same day. After receiving your funded account, you can start requesting payouts within 24 hours, subject to the applicable payout terms.",
      "Our goal is to make your journey simple, transparent, and smooth.",
    ],
  },
  why_choose: {
    eyebrow: "Why IndiFunded",
    heading: "Why Choose IndiFunded – An Indian Prop Trading Platform?",
    items: [
      {
        t: "Transparent Trading Rules",
        d: "Every profit target, drawdown limit, and trading-day rule is published clearly before you choose a challenge.",
        icon: "Scale",
      },
      {
        t: "Indian Stock Market Focus",
        d: "Built around NIFTY, BANK NIFTY, and INR-denominated accounts with no foreign-currency conversion fees.",
        icon: "Sparkles",
      },
      {
        t: "Multiple Funding Programs",
        d: "Pick from Classic Challenges, 1-Step evaluations, or Instant Funding with a one-time INR fee and no subscription.",
        icon: "Wallet",
      },
      {
        t: "Clearly Defined Profit Sharing",
        d: "Published profit splits of 70% on Classic Challenges and 80%–90% on Track 02 programs with no hidden recurring charges.",
        icon: "Clock3",
      },
      {
        t: "Payout Information and Verification",
        d: "Check published INR payout records in our tracker or look up any Payout ID with last-4 UTR masking.",
        icon: "ShieldCheck",
      },
      {
        t: "Trader Support and Dashboard",
        d: "Track account metrics, risk caps, and evaluation progress in one dashboard with support via WhatsApp, email, and phone.",
        icon: "Headphones",
      },
    ],
  },
  home_copy: {
    platform_eyebrow: "Trading platform",
    platform_heading: "NIFTY & BANK NIFTY Trading Platform",
    platform_subtitle:
      "Monitor NIFTY, BANK NIFTY, SENSEX, and FINNIFTY charts alongside simulated evaluation risk limits, drawdown metrics, and account progress inside your dashboard.",
    platform_cta: "Explore platform",
    latest_payouts_eyebrow: "Latest payouts",
    latest_payouts_heading: "Paid, and verifiable",
    latest_payouts_subtitle:
      "Each published payout can be checked with its Payout ID.",
    latest_payouts_cta: "Verify a payout",
    weekly_chip: "Weekly Highest Payout",
    weekly_heading: "This week's top winners, by plan",
    weekly_subtitle:
      "Highest payouts from IndiFunded traders in the last 7 days — the leaderboard resets every Monday.",
    weekly_badge: "Top of the Week",
    leaderboard_eyebrow_prefix: "Monthly leaderboard",
    leaderboard_heading: "Top 10 traders this month",
    leaderboard_subtitle: "Ranked by verified performance and payouts.",
    leaderboard_cta: "Full leaderboard",
    reviews_eyebrow: "Trader voices",
    reviews_heading: "Real Traders. Real Experiences.",
    reviews_subtitle: "Short trader video stories & verified reviews.",
    reviews_stat_value: "70%–90%",
    reviews_stat_label:
      "Profit split across Classic (70%) & Instant / 1-Step (80%–90%)",
    faq_eyebrow: "The details matter",
    faq_heading_line1: "Questions?",
    faq_heading_line2: "Let's clear them up.",
    faq_cta: "All questions",
    closing_eyebrow: "Your next move",
    closing_title_prefix: "Start your",
    closing_title_highlight: "IndiFunded",
    closing_title_suffix: "challenge.",
    closing_cta: "Choose your challenge",
    closing_subtitle: "Read the rules. Find your plan. Trade with purpose.",
  },
  home_sections: {
    plans: true,
    payouts: true,
    trader_videos: true,
    success_stories: true,
    awards: true,
    trust: true,
    reviews: true,
    steps: true,
    benefits: true,
    calculator: true,
    community: true,
    blogs: true,
    faq: true,
    support: true,
  },
  evaluation_risk: {
    profit_target_pct: 8,
    max_loss_limit: 20,
    daily_loss_limit_pct: 5,
    min_trading_days: 10,
    total_trading_days: 30,
    trades_per_day: 5,
    profit_accuracy_pct: 70,
    profit_split: 70,
    consistency_rule_pct: 100,
  },
  // Trust & Transparency — every value and label is managed by the admin (Site Settings → Trust).
  trust: {
    enabled: true,
    stories_enabled: true,
    hide_sample_payouts: false,
    heading: "Trust & Transparency",
    subtitle:
      "Real numbers, registered company details and verifiable payouts.",
    labels: {
      page_chip: "Trust Center",
      home_eyebrow: "Verified & registered",
      verify_cta: "Verify a payout",
      trust_center_cta: "Trust center",
      payout_records_cta: "Payout records",
      home_proofs_heading: "Genuine payout proofs",
      page_proofs_heading: "Payout proofs",
      stories_heading: "Trader success stories",
      verified_badge: "Verified payout",
      trader_id_label: "Trader ID",
      account_id_label: "Account ID",
      requested_label: "Requested",
      paid_label: "Paid",
      method_label: "Method",
      utr_label: "UTR",
      withdrawn_label: "withdrawn",
      company_fallback_heading: "Company details",
      support_team_heading: "Support team",
      support_team_empty_prefix: "Reach us any time at",
      support_team_empty_fallback: "our support email",
      instagram_label: "Instagram",
      telegram_label: "Telegram",
      company_band_eyebrow: "Company & transparency",
      company_band_heading: "Who you are trading with",
    },
    stats: [
      { label: "Total Amount Paid", value: "₹0" },
      { label: "Successful Payouts", value: "0" },
      { label: "Active Users", value: "0" },
      { label: "Total Traders", value: "0" },
    ],
    company: {
      legal_name: "BRVS Education Pvt Ltd",
      gst: "GSTIN — to be added",
      cin: "CIN — to be added",
      pan: "PAN — to be added",
      address: "Unique Square, Causeway, Katargam, Surat, Gujarat, India",
      phone: "+91 78019 20564",
      email: "support@indifunded.com",
      instagram: "https://www.instagram.com/indifunded",
      telegram: "",
    },
    documents: [],
    support_team: [],
    payout_proofs: [],
    credentials: [],
    stories: [],
  },
  video_reviews: {
    enabled: true,
    heading: "The people behind the payouts",
    subtitle: "Trading journeys, in their own words.",
    items: [],
  },
  gallery: {
    enabled: true,
    show_on_home: true,
    items: [],
  },
  testimonials: [
    {
      q: "Passing the challenge isn't easy, but it's worth it. You learn so much about yourself as a trader. IndiFunded truly pushes you to the next level.",
      a: "Rahul Chouhan",
      r: "Standard Challenge Trader",
    },
    {
      q: "Payout in 18 hours. I've tried 3 other prop firms — none come close. This is the one for Indian traders.",
      a: "Priya Sharma",
      r: "Standard Challenge Trader",
    },
    {
      q: "The risk cap is a blessing. I focus on my strategy, not on worrying about blowing up my savings.",
      a: "Arjun Menon",
      r: "Standard Challenge Trader",
    },
  ],
  faq_groups: [
    {
      title: "Trust & Transparency",
      items: [
        {
          q: "What is IndiFunded?",
          a: "IndiFunded is an Indian prop trading and skill-evaluation platform for NIFTY, BANK NIFTY, and FIN NIFTY traders. Prove discipline through structured programmes and earn performance rewards in INR to UPI or bank.",
        },
        {
          q: "Is IndiFunded legit and a registered company?",
          a: "Yes — IndiFunded is operated by BRVS Education Pvt Ltd (Surat, Gujarat, India), a legally registered Indian company with verifiable company details and Hindi & English support via support@indifunded.com and +91 78019 20564.",
        },
        {
          q: "Is IndiFunded a stockbroker or registered with SEBI?",
          a: "No — IndiFunded is not a stockbroker, portfolio manager, or investment adviser, is not registered with SEBI, and does not provide stock tips, signals, or investment advice.",
        },
        {
          q: "Is it simulated capital or real payouts?",
          a: "Evaluation and programme accounts hold simulated/virtual capital during assessment (no real money is traded by you on the simulator). Qualifying traders who satisfy published rules and complete KYC receive real INR payouts to verified UPI or bank.",
        },
        {
          q: "Who is eligible to join?",
          a: "Residents of India (or eligible regions) aged 18 or older with accurate details and valid KYC (PAN/ID plus your own bank/UPI) for payouts.",
        },
        {
          q: "How do I contact support or get help in Hindi?",
          a: "Yes — support is available in both English and Hindi via live chat, email (support@indifunded.com), WhatsApp, and phone (+91 78019 20564).",
        },
      ],
    },
    {
      title: "Challenge & Accounts",
      items: [
        {
          q: "How does the challenge work?",
          a: "1-Step Challenge: 10% profit target, 3% daily loss, 6% overall max loss, min 3 trading days, no time limit. 2-Step Challenge: Phase 1 is 8%, Phase 2 is 5%, 5% daily loss, 10% overall max loss, min 3 trading days per phase, no time limit. Classic point-based plans are also available on the Challenges page.",
        },
        {
          q: "How does NIFTY and BANK NIFTY funded trading work?",
          a: "On IndiFunded Classic Challenges, evaluation focuses on NIFTY and BANK NIFTY intraday option buying (550 to 1,000 net premium points across plans). Track 02 Instant Funding, 1-Step, and 2-Step programmes support NIFTY, BANK NIFTY, and FIN NIFTY index options in MIS and NRML modes.",
        },
        {
          q: "How does Instant Funding work?",
          a: "Skip the evaluation phase completely. Instant Funding carries a 3% daily loss limit and 5% trailing drawdown (Intraday or EOD) that locks permanently at your starting balance once you reach +5% profit, with an 80% bi-weekly or 90% monthly profit split.",
        },
        {
          q: "What account sizes are available?",
          a: "Instant Funding and 2-Step programmes range from ₹50,000 up to ₹10,00,000 (₹50K, ₹1L, ₹2L, ₹3L, ₹5L, ₹10L). 1-Step programmes range from ₹1,00,000 up to ₹10,00,000. Check the Challenges page for currently active plans.",
        },
        {
          q: "What is the ₹999 Starter pack?",
          a: "A launch-price ₹50,000 2-Step Challenge priced at ₹999. Extra discount codes cannot be applied to it, and launch pricing may be withdrawn without prior notice. Eligible 3rd-payout fee refunds still apply.",
        },
        {
          q: "What does the programme fee include?",
          a: "A one-time INR fee (no monthly subscription) covering dashboard/simulator access, GST tax invoice, performance analytics, achievement certificate, eligible payouts, and live chat & email support.",
        },
        {
          q: "Is GST included in the fee?",
          a: "Yes — 18% GST is included where stated on pricing/checkout, and a GST tax invoice is emailed to your registered address.",
        },
        {
          q: "Is there a time limit to pass the challenge?",
          a: "1-Step and 2-Step challenges have no maximum time limit to pass. However, a 30-calendar-day inactivity rule applies (reminder emails are sent around day 21 and day 27).",
        },
        {
          q: "Can I have multiple accounts?",
          a: "Yes — traders may hold multiple/stackable accounts up to the published allocation limit, provided there is no cross-account hedging, copy trading, or coordinated trading.",
        },
        {
          q: "Can I upgrade my account size?",
          a: "Yes — pay the difference to move to a larger size of the same challenge type while you have no open positions, balance at or above starting balance, and before your first payout. Progress does not carry over, discount codes do not apply, and earned Phase 2 or already funded accounts cannot be upgraded.",
        },
        {
          q: "Is there a free trial?",
          a: "When enabled, traders can claim one 14-day ₹1,00,000 1-Step free trial per person/mobile number. Hit the 10% target to earn a 20% off code valid for 7 days (excludes ₹999 Starter). Free trials are never funded and do not pay out.",
        },
      ],
    },
    {
      title: "Rules & Platform",
      items: [
        {
          q: "What instruments can I trade?",
          a: "NSE index options — NIFTY, BANK NIFTY, and FIN NIFTY — in both MIS (intraday) and NRML (positional) modes. Non-index stocks are unavailable on the index-options simulator.",
        },
        {
          q: "What is the Option Selling add-on?",
          a: "An optional one-time add-on priced by account size that unlocks broker-style margin for option selling and hedged strategies (including hedged setups on ₹50K/₹1L accounts). It carries over to the next phase and funded stage.",
        },
        {
          q: "Are Basket orders supported?",
          a: "Yes — multi-leg strategies (straddle, spread, iron condor) can be executed in one click using Basket orders for free. Option selling legs require the Option Selling add-on.",
        },
        {
          q: "What is the difference between EOD and Intraday trailing drawdown?",
          a: "Intraday trailing tracks live equity peaks in real time (including unrealized open profits). End-of-Day (EOD) trailing updates only once at market close using the closing balance, giving intraday trades more breathing room.",
        },
        {
          q: "Are there simulated brokerage and statutory charges?",
          a: "Yes — realistic discount-broker NSE index options charges apply to the virtual balance: ₹20 per executed order plus STT, exchange transaction charges, SEBI turnover fee, stamp duty, and GST.",
        },
        {
          q: "What is Lightning mode?",
          a: "A fast single-screen trading view supporting up to 4 charts on desktop (1–2 charts on phone) with optional 1-click order execution.",
        },
        {
          q: "What happens if I fail a challenge?",
          a: "The account ends and you owe nothing more — your personal capital is never at risk. Eligible failed attempts receive a 25% off retry code valid for 7 days.",
        },
      ],
    },
    {
      title: "Payouts & Refunds",
      items: [
        {
          q: "What are the payout cycles and profit split?",
          a: "Track 02 programmes pay 80% on bi-weekly (14-day) cycles or 90% on monthly (30-day) cycles (min 3 trading days per cycle, KYC verified, no breach). Track 01 Classic plans carry a 70% split. Within 24 hours of profit verification, approved payouts are sent via UPI or IMPS/NEFT.",
        },
        {
          q: "Do I get my challenge fee back?",
          a: "Yes — for qualifying purchases on or after 14 September 2026, your net programme fee paid (including GST, after discounts/points) is refunded with your 3rd approved Performance reward within 3 business days to your verified UPI/bank, once per purchase.",
        },
        {
          q: "What is the refund policy?",
          a: "Full refund within 7 calendar days of purchase if ZERO trades have been placed (opening the simulator or reading rules does not count as a trade). Approved refunds credit back to the original payment method within 5–7 business days. After the first trade is placed, the fee is non-refundable.",
        },
        {
          q: "How fast is account delivery?",
          a: "Digital delivery only (no physical shipping or charges). Account access usually arrives within minutes of confirmed payment and always within 24 hours — otherwise you are eligible for a full refund even after 7 days.",
        },
        {
          q: "How does account scaling work?",
          a: "After 2 payouts, 10% total profit, and 60 days, eligible accounts scale by +25% of the original account size per scale-up (e.g., ₹10L → ₹12.5L → ₹15L, up to ₹40L). Scaling requests are reviewed within 24 hours.",
        },
      ],
    },
  ],
  rules: {
    title: "General Rules, Challenge Structure & Funded Account Policies",
    subtitle:
      "These rules apply to all IndiFunded challenges unless a specific challenge has a separate condition.",
    items: [
      {
        t: "No Hidden Rules & 70/30 Profit Split",
        d: "Transparent trading policy with no undisclosed conditions. Traders receive 70% of profits generated in funded accounts; 30% goes to IndiFunded.",
        i: "Scale",
      },
      {
        t: "Real Funded Account & 24-Hour Payouts",
        d: "Pass the challenge to receive a real funded account on Zerodha, Angel One, Upstox, Dhan, or ATS. No minimum/maximum profit criteria — payouts processed within 24 hours.",
        i: "CheckCircle2",
      },
      {
        t: "Challenge vs. Funded Trading Segments",
        d: "Challenge accounts trade NIFTY & BANK NIFTY Options (Intraday Option Buying Only). Real funded accounts have no additional IndiFunded segment restrictions.",
        i: "BookOpen",
      },
      {
        t: "20% Funded Max Drawdown (No Virtual Loss Limit)",
        d: "There is no loss limit during the virtual challenge evaluation phase. Real funded accounts carry a 20% maximum drawdown limit.",
        i: "ShieldCheck",
      },
      {
        t: "Trading Days & Point Calculation",
        d: "Points equal the buying-to-selling premium difference. Only days on which a trade is actually executed count toward challenge duration.",
        i: "TrendingDown",
      },
      {
        t: "Evaluation & Scaling Up to ₹7,00,000",
        d: "Based on performance, IndiFunded may increase allocated capital in ₹1,00,000 monthly increments up to ₹7,00,000, with no fixed funded time limit.",
        i: "Users",
      },
    ],
  },
  about: {
    title: "Built for Indian traders. Run by traders.",
    intro:
      "IndiFunded is India's first prop trading firm, operated by BRVS Education Pvt Ltd. We trade our own capital and fund skilled traders under a profit-sharing model — no third-party investors, no retail advisory, no hidden strings.",
    cards: [
      {
        t: "Our Mission",
        d: "Empower Indian traders with capital, not just courses. Give disciplined retail talent a path to professional trading.",
      },
      {
        t: "Our Promise",
        d: "Transparent rules across both tracks: 70% split on Classic Challenges and 80%–90% on Instant / 1-Step, with 24-hour verified payouts and zero hidden fees.",
      },
      {
        t: "Who We Are",
        d: "A team of traders, engineers, and operators who've experienced the frustration of being capital-constrained in markets.",
      },
    ],
    footer_title: "Why we exist",
    footer_text:
      "Too many traders have faced financial stress by risking their own savings. We're here to change that. Prove your skill — we'll provide the capital.",
  },
  benefits: {
    title: "Why IndiFunded",
    subtitle: "Everything you get when you become a funded trader with us.",
    items: [
      {
        t: "No Time Limits on Funded & 1-Step",
        d: "Funded Classic, Instant Funding, and 1-Step Challenge accounts carry no maximum time limit — focus on discipline, not the clock.",
        i: "Clock",
      },
      {
        t: "Fast Verified Payouts",
        d: "Profit split processed within 24 hours of verification via UPI or IMPS/NEFT banking channels.",
        i: "CircleDollarSign",
      },
      {
        t: "Defined Risk Protection",
        d: "Strict max loss limits (20% on Classic Funded, 3% daily / 5%–6% overall on Instant & 1-Step) mean your personal capital is never at risk.",
        i: "ShieldCheck",
      },
      {
        t: "Best Trading Platforms",
        d: "Trade on Zerodha, Angel One, Dhan, Upstox, or the IndiFunded Web Terminal — your familiar setup.",
        i: "Zap",
      },
      {
        t: "Trader Community",
        d: "Join a network of like-minded Indian traders with insights, leaderboard tracking, and dedicated support.",
        i: "Star",
      },
      {
        t: "Scale Your Capital",
        d: "Classic ₹2L+ accounts scale up to ₹7,00,000, and Instant / 1-Step programs offer funded capital up to ₹10,00,000.",
        i: "TrendingUp",
      },
    ],
  },
  live_counter: {
    enabled: true,
    heading: "Trusted by India's growing trader community",
    items: [
      { label: "Traders Funded", value: 5247, suffix: "+", prefix: "" },
      { label: "Total Payouts", value: 12480000, suffix: "", prefix: "₹" },
      { label: "Profit Split", value: 70, suffix: "%", prefix: "" },
      { label: "Payout Speed", value: 24, suffix: "h", prefix: "" },
    ],
  },
  payouts_page: {
    heading: "Real payouts. Real traders. Real fast.",
    subtitle:
      "Every payout below is a verified transfer to a funded IndiFunded trader within 24 hours of profit verification.",
    show_request_form: true,
    items: [
      {
        name: "Vivek Raut",
        plan: "Starter",
        amount: 6700,
        city: "Pune",
        days_ago: 1,
      },
      {
        name: "Priya Sharma",
        plan: "Pro",
        amount: 34200,
        city: "Mumbai",
        days_ago: 1,
      },
      {
        name: "Arjun Menon",
        plan: "Standard",
        amount: 18450,
        city: "Bengaluru",
        days_ago: 2,
      },
      {
        name: "Rahul Chouhan",
        plan: "Standard",
        amount: 22800,
        city: "Indore",
        days_ago: 2,
      },
      {
        name: "Karthik R.",
        plan: "Pro",
        amount: 41250,
        city: "Chennai",
        days_ago: 3,
      },
      {
        name: "Neha Gupta",
        plan: "Starter",
        amount: 8900,
        city: "Delhi",
        days_ago: 3,
      },
      {
        name: "Manish P.",
        plan: "Standard",
        amount: 15600,
        city: "Ahmedabad",
        days_ago: 4,
      },
      {
        name: "Sneha K.",
        plan: "Pro",
        amount: 29750,
        city: "Hyderabad",
        days_ago: 4,
      },
      {
        name: "Rohan Desai",
        plan: "Standard",
        amount: 12300,
        city: "Nagpur",
        days_ago: 5,
      },
      {
        name: "Ananya M.",
        plan: "Pro",
        amount: 47800,
        city: "Kolkata",
        days_ago: 5,
      },
      {
        name: "Faizan Sheikh",
        plan: "Standard",
        amount: 19650,
        city: "Lucknow",
        days_ago: 6,
      },
      {
        name: "Deepika V.",
        plan: "Pro",
        amount: 52400,
        city: "Jaipur",
        days_ago: 6,
      },
    ],
  },
};
