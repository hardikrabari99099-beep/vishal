// Client-side Black-Scholes & strike chain generator synchronized with server/market-data.ts

export const OPTION_UNDERLYINGS = [
  {
    symbol: "NIFTY",
    label: "NIFTY 50",
    exchange: "NSE",
    lot: 65,
    step: 50,
    expiryDay: 4,
    fallbackSpot: 25450,
  },
  {
    symbol: "BANKNIFTY",
    label: "BANK NIFTY",
    exchange: "NSE",
    lot: 30,
    step: 100,
    expiryDay: 3,
    fallbackSpot: 62350,
  },
  {
    symbol: "FINNIFTY",
    label: "FIN NIFTY",
    exchange: "NSE",
    lot: 65,
    step: 50,
    expiryDay: 2,
    fallbackSpot: 28280,
  },
  {
    symbol: "MIDCPNIFTY",
    label: "MIDCAP NIFTY",
    exchange: "NSE",
    lot: 120,
    step: 25,
    expiryDay: 1,
    fallbackSpot: 17870,
  },
  {
    symbol: "SENSEX",
    label: "BSE SENSEX",
    exchange: "BSE",
    lot: 20,
    step: 100,
    expiryDay: 5,
    fallbackSpot: 82600,
  },
  {
    symbol: "NIFTYNEXT50",
    label: "NIFTY NEXT 50",
    exchange: "NSE",
    lot: 25,
    step: 100,
    expiryDay: 4,
    fallbackSpot: 68500,
  },
  {
    symbol: "BANKEX",
    label: "BSE BANKEX",
    exchange: "BSE",
    lot: 15,
    step: 100,
    expiryDay: 1,
    fallbackSpot: 70170,
  },
];

export const STOCK_FUTURE_SPECS = [
  {
    symbol: "RELIANCE",
    label: "Reliance Ind.",
    exchange: "NSE",
    lot: 500,
    fallbackSpot: 1345,
  },
  {
    symbol: "HDFCBANK",
    label: "HDFC Bank",
    exchange: "NSE",
    lot: 550,
    fallbackSpot: 1750,
  },
  {
    symbol: "TCS",
    label: "TCS",
    exchange: "NSE",
    lot: 175,
    fallbackSpot: 3800,
  },
  {
    symbol: "INFY",
    label: "Infosys",
    exchange: "NSE",
    lot: 400,
    fallbackSpot: 1850,
  },
  {
    symbol: "ICICIBANK",
    label: "ICICI Bank",
    exchange: "NSE",
    lot: 700,
    fallbackSpot: 1300,
  },
  {
    symbol: "SBIN",
    label: "SBI",
    exchange: "NSE",
    lot: 750,
    fallbackSpot: 810,
  },
  {
    symbol: "TATAMOTORS",
    label: "Tata Motors",
    exchange: "NSE",
    lot: 550,
    fallbackSpot: 760,
  },
  {
    symbol: "ITC",
    label: "ITC",
    exchange: "NSE",
    lot: 1600,
    fallbackSpot: 430,
  },
  {
    symbol: "BHARTIARTL",
    label: "Bharti Airtel",
    exchange: "NSE",
    lot: 475,
    fallbackSpot: 1650,
  },
  {
    symbol: "AXISBANK",
    label: "Axis Bank",
    exchange: "NSE",
    lot: 625,
    fallbackSpot: 1150,
  },
  {
    symbol: "KOTAKBANK",
    label: "Kotak Bank",
    exchange: "NSE",
    lot: 400,
    fallbackSpot: 1950,
  },
  { symbol: "LT", label: "L&T", exchange: "NSE", lot: 150, fallbackSpot: 3500 },
  {
    symbol: "BAJFINANCE",
    label: "Bajaj Finance",
    exchange: "NSE",
    lot: 125,
    fallbackSpot: 7000,
  },
  {
    symbol: "WIPRO",
    label: "Wipro",
    exchange: "NSE",
    lot: 3000,
    fallbackSpot: 295,
  },
  {
    symbol: "SUNPHARMA",
    label: "Sun Pharma",
    exchange: "NSE",
    lot: 350,
    fallbackSpot: 1820,
  },
  {
    symbol: "MARUTI",
    label: "Maruti Suzuki",
    exchange: "NSE",
    lot: 50,
    fallbackSpot: 12400,
  },
  {
    symbol: "ADANIENT",
    label: "Adani Ent.",
    exchange: "NSE",
    lot: 300,
    fallbackSpot: 2450,
  },
  {
    symbol: "TATASTEEL",
    label: "Tata Steel",
    exchange: "NSE",
    lot: 5500,
    fallbackSpot: 152,
  },
  {
    symbol: "HAL",
    label: "HAL",
    exchange: "NSE",
    lot: 150,
    fallbackSpot: 4200,
  },
  {
    symbol: "BEL",
    label: "BEL",
    exchange: "NSE",
    lot: 2850,
    fallbackSpot: 290,
  },
  {
    symbol: "NTPC",
    label: "NTPC",
    exchange: "NSE",
    lot: 1500,
    fallbackSpot: 375,
  },
  {
    symbol: "ONGC",
    label: "ONGC",
    exchange: "NSE",
    lot: 2250,
    fallbackSpot: 265,
  },
  {
    symbol: "POWERGRID",
    label: "Power Grid",
    exchange: "NSE",
    lot: 1800,
    fallbackSpot: 315,
  },
  {
    symbol: "HINDUNILVR",
    label: "HUL",
    exchange: "NSE",
    lot: 300,
    fallbackSpot: 2380,
  },
  {
    symbol: "ASIANPAINT",
    label: "Asian Paints",
    exchange: "NSE",
    lot: 200,
    fallbackSpot: 2400,
  },
  {
    symbol: "TITAN",
    label: "Titan",
    exchange: "NSE",
    lot: 175,
    fallbackSpot: 3450,
  },
  {
    symbol: "ULTRACEMCO",
    label: "UltraTech Cem.",
    exchange: "NSE",
    lot: 50,
    fallbackSpot: 11400,
  },
  {
    symbol: "DMART",
    label: "DMart",
    exchange: "NSE",
    lot: 150,
    fallbackSpot: 3850,
  },
  {
    symbol: "TRENT",
    label: "Trent",
    exchange: "NSE",
    lot: 100,
    fallbackSpot: 5600,
  },
  {
    symbol: "JSWSTEEL",
    label: "JSW Steel",
    exchange: "NSE",
    lot: 675,
    fallbackSpot: 980,
  },
  {
    symbol: "COALINDIA",
    label: "Coal India",
    exchange: "NSE",
    lot: 1050,
    fallbackSpot: 410,
  },
  {
    symbol: "HCLTECH",
    label: "HCL Tech",
    exchange: "NSE",
    lot: 350,
    fallbackSpot: 1780,
  },
  {
    symbol: "TECHM",
    label: "Tech Mahindra",
    exchange: "NSE",
    lot: 600,
    fallbackSpot: 1650,
  },
  {
    symbol: "ETERNAL",
    label: "Eternal",
    exchange: "NSE",
    lot: 2000,
    fallbackSpot: 245,
  },
  {
    symbol: "IRCTC",
    label: "IRCTC",
    exchange: "NSE",
    lot: 875,
    fallbackSpot: 810,
  },
  {
    symbol: "SUZLON",
    label: "Suzlon",
    exchange: "NSE",
    lot: 1000,
    fallbackSpot: 60,
  },
  {
    symbol: "JIOFIN",
    label: "Jio Financial",
    exchange: "NSE",
    lot: 1500,
    fallbackSpot: 295,
  },
  {
    symbol: "BANKBARODA",
    label: "Bank of Baroda",
    exchange: "NSE",
    lot: 2925,
    fallbackSpot: 245,
  },
  {
    symbol: "PNB",
    label: "PNB",
    exchange: "NSE",
    lot: 4000,
    fallbackSpot: 105,
  },
  {
    symbol: "INDUSINDBK",
    label: "IndusInd Bank",
    exchange: "NSE",
    lot: 500,
    fallbackSpot: 990,
  },
  {
    symbol: "DRREDDY",
    label: "Dr. Reddy's",
    exchange: "NSE",
    lot: 625,
    fallbackSpot: 1250,
  },
  {
    symbol: "CIPLA",
    label: "Cipla",
    exchange: "NSE",
    lot: 650,
    fallbackSpot: 1510,
  },
  {
    symbol: "ADANIPORTS",
    label: "Adani Ports",
    exchange: "NSE",
    lot: 400,
    fallbackSpot: 1280,
  },
  {
    symbol: "BSE",
    label: "BSE",
    exchange: "NSE",
    lot: 125,
    fallbackSpot: 5200,
  },
  {
    symbol: "CDSL",
    label: "CDSL",
    exchange: "NSE",
    lot: 475,
    fallbackSpot: 1480,
  },
  {
    symbol: "RVNL",
    label: "RVNL",
    exchange: "NSE",
    lot: 1500,
    fallbackSpot: 420,
  },
  {
    symbol: "TATAPOWER",
    label: "Tata Power",
    exchange: "NSE",
    lot: 1450,
    fallbackSpot: 410,
  },
  {
    symbol: "BAJAJ-AUTO",
    label: "Bajaj Auto",
    exchange: "NSE",
    lot: 75,
    fallbackSpot: 9100,
  },
  {
    symbol: "EICHERMOT",
    label: "Eicher Motors",
    exchange: "NSE",
    lot: 175,
    fallbackSpot: 4950,
  },
  {
    symbol: "HEROMOTOCO",
    label: "Hero MotoCorp",
    exchange: "NSE",
    lot: 150,
    fallbackSpot: 4550,
  },
  {
    symbol: "M&M",
    label: "M&M",
    exchange: "NSE",
    lot: 200,
    fallbackSpot: 2950,
  },
  {
    symbol: "PAYTM",
    label: "Paytm",
    exchange: "NSE",
    lot: 500,
    fallbackSpot: 860,
  },
];

export const UNDERLYING_MAP = Object.fromEntries(
  OPTION_UNDERLYINGS.map((u) => [u.symbol, u]),
);

export const STOCK_FUTURE_MAP = Object.fromEntries(
  STOCK_FUTURE_SPECS.map((s) => [s.symbol, { ...s, step: 50, expiryDay: 4 }]),
);

export const INDEX_FUTURE_SYMBOLS_SET = new Set(
  OPTION_UNDERLYINGS.map((u) => u.symbol),
);

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function getOptionSpec(symbol = "NIFTY") {
  const clean = String(symbol || "NIFTY").toUpperCase();
  return (
    UNDERLYING_MAP[clean] || STOCK_FUTURE_MAP[clean] || OPTION_UNDERLYINGS[0]
  );
}

export function getUpcomingExpiries(underlying = "NIFTY", count = 4) {
  const spec = getOptionSpec(underlying);
  const now = new Date();
  const targetDay = spec.expiryDay ?? 4;
  const out = [];
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i < 45 && out.length < count; i++) {
    if (d.getDay() === targetDay) {
      const diffDays = Math.max(
        0.4,
        Math.round((d.getTime() - now.getTime()) / 86400000),
      );
      const dayNum = String(d.getDate()).padStart(2, "0");
      const mon = MONTHS[d.getMonth()];
      const label = `${dayNum} ${mon}`;
      const isMonthly = i >= 21;
      out.push({
        id: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${dayNum}`,
        label,
        tag:
          out.length === 0
            ? "Weekly"
            : isMonthly
              ? "Monthly"
              : `W+${out.length}`,
        dteDays: Math.max(1, diffDays),
      });
    }
    d.setDate(d.getDate() + 1);
  }
  return out;
}

function normCdf(x) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-ax * ax);
  return 0.5 * (1 + sign * y);
}

export function computeOptionPremium(
  spot,
  strike,
  optionType,
  ivPct = 14.5,
  dteDays = 4,
) {
  const S = Math.max(1, Number(spot) || 1);
  const K = Math.max(1, Number(strike) || 1);
  const T = Math.max(0.4 / 365, dteDays / 365);
  const r = 0.068;
  const sigma = Math.max(0.08, ivPct / 100);
  const sqrtT = Math.sqrt(T);
  const d1 =
    (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const discK = K * Math.exp(-r * T);
  const raw =
    optionType === "CE"
      ? S * normCdf(d1) - discK * normCdf(d2)
      : discK * normCdf(-d2) - S * normCdf(-d1);
  return Math.max(0.05, +raw.toFixed(2));
}

function deterministicStat(strike, salt) {
  const n = Math.abs(Math.sin(strike * 12.9898 + salt * 78.233) * 43758.5453);
  return n - Math.floor(n);
}

export function formatLac(num) {
  const n = Number(num) || 0;
  if (n >= 100000) return `${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function buildOptionChain({
  underlying = "NIFTY",
  spot,
  prevClose,
  liveQuoteMap = {},
  dteDays = 4,
  sideCount = 6,
}) {
  const spec = getOptionSpec(underlying);
  const activeSpot = Number(spot) || spec.fallbackSpot;
  const activePrev = Number(prevClose) || activeSpot * 0.996;
  const step = spec.step;
  const atm = Math.round(activeSpot / step) * step;

  const rows = [];
  for (let offset = -sideCount; offset <= sideCount; offset++) {
    const strike = atm + offset * step;
    const ceSymbol = `${spec.symbol}${strike}CE`;
    const peSymbol = `${spec.symbol}${strike}PE`;
    const ceQuote = liveQuoteMap[ceSymbol];
    const peQuote = liveQuoteMap[peSymbol];

    const moneyness = Math.abs(strike - activeSpot) / activeSpot;
    const iv = 13.8 + moneyness * 42;

    const ceTheo = computeOptionPremium(activeSpot, strike, "CE", iv, dteDays);
    const cePrevTheo = computeOptionPremium(
      activePrev,
      strike,
      "CE",
      iv + 0.4,
      dteDays + 0.5,
    );
    const ceLtp = ceQuote?.ltp ? Number(ceQuote.ltp) : ceTheo;
    const ceChgPct =
      ceQuote?.changePct ??
      (cePrevTheo > 0
        ? +(((ceLtp - cePrevTheo) / cePrevTheo) * 100).toFixed(2)
        : 0);
    const ceSpread = Math.max(0.05, +(ceLtp * 0.004).toFixed(2));

    const peTheo = computeOptionPremium(activeSpot, strike, "PE", iv, dteDays);
    const pePrevTheo = computeOptionPremium(
      activePrev,
      strike,
      "PE",
      iv + 0.4,
      dteDays + 0.5,
    );
    const peLtp = peQuote?.ltp ? Number(peQuote.ltp) : peTheo;
    const peChgPct =
      peQuote?.changePct ??
      (pePrevTheo > 0
        ? +(((peLtp - pePrevTheo) / pePrevTheo) * 100).toFixed(2)
        : 0);
    const peSpread = Math.max(0.05, +(peLtp * 0.004).toFixed(2));

    const ceDistanceFactor = Math.exp(
      -Math.pow((strike - activeSpot) / (step * 4.5), 2),
    );
    const peDistanceFactor = Math.exp(
      -Math.pow((activeSpot - strike) / (step * 4.5), 2),
    );
    const ceOi = Math.round(
      (240000 + deterministicStat(strike, 1) * 1800000) *
        (0.45 + ceDistanceFactor),
    );
    const peOi = Math.round(
      (260000 + deterministicStat(strike, 2) * 1950000) *
        (0.45 + peDistanceFactor),
    );
    const ceVol = Math.round(ceOi * (1.4 + deterministicStat(strike, 3) * 2.2));
    const peVol = Math.round(peOi * (1.4 + deterministicStat(strike, 4) * 2.2));

    rows.push({
      strike,
      isAtm: strike === atm,
      ceSymbol,
      peSymbol,
      lot: spec.lot,
      exchange: spec.exchange,
      ce: {
        symbol: ceSymbol,
        ltp: +ceLtp.toFixed(2),
        bid: Math.max(0.05, +(ceLtp - ceSpread).toFixed(2)),
        ask: +(ceLtp + ceSpread).toFixed(2),
        chgPct: ceChgPct,
        oi: ceOi,
        vol: ceVol,
        iv: +iv.toFixed(1),
      },
      pe: {
        symbol: peSymbol,
        ltp: +peLtp.toFixed(2),
        bid: Math.max(0.05, +(peLtp - peSpread).toFixed(2)),
        ask: +(peLtp + peSpread).toFixed(2),
        chgPct: peChgPct,
        oi: peOi,
        vol: peVol,
        iv: +iv.toFixed(1),
      },
    });
  }

  return { spec, atm, rows };
}

export function isFutureSymbol(sym = "") {
  const upper = String(sym || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  return /^[A-Z&-]{2,14}?(\d{2}[A-Z]{3})?FUT$/.test(upper) && upper !== "FUT";
}

export function computeFuturePrice(spot, dteDays = 20, rate = 0.068) {
  const s = Math.max(1, Number(spot) || 1);
  const d = Math.max(1, Number(dteDays) || 1);
  return +(s * Math.exp(rate * (d / 365))).toFixed(2);
}

function lastThursdayOfMonth(year, monthIdx) {
  const lastDay = new Date(year, monthIdx + 1, 0);
  const diff = (lastDay.getDay() - 4 + 7) % 7;
  lastDay.setDate(lastDay.getDate() - diff);
  return lastDay;
}

export function getUpcomingMonthlyFutures(underlying = "NIFTY", count = 12) {
  const spec = getOptionSpec(underlying);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const limit = Math.max(1, Math.min(12, count));
  const out = [];
  for (let offset = 0; offset < limit + 4 && out.length < limit; offset++) {
    const dt = lastThursdayOfMonth(
      today.getFullYear(),
      today.getMonth() + offset,
    );
    if (dt.getTime() < today.getTime()) continue;
    const dteDays = Math.max(
      1,
      Math.round((dt.getTime() - today.getTime()) / 86400000),
    );
    const yy = String(dt.getFullYear()).slice(-2);
    const mon = MONTHS[dt.getMonth()].toUpperCase();
    const dayNum = String(dt.getDate()).padStart(2, "0");
    const tag =
      out.length === 0
        ? "Near"
        : out.length === 1
          ? "Next"
          : out.length === 2
            ? "Far"
            : `M+${out.length + 1}`;
    out.push({
      symbol: `${spec.symbol}${yy}${mon}FUT`,
      monthCode: `${yy}${mon}`,
      label: `${dayNum} ${MONTHS[dt.getMonth()]}`,
      shortLabel: `${MONTHS[dt.getMonth()]} FUT`,
      tag,
      dteDays,
      lot: spec.lot,
      exchange: spec.exchange,
      underlyingSymbol: spec.symbol,
    });
  }
  return out;
}

export function extractUnderlyingFromSymbol(sym = "") {
  const upper = String(sym || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  const optMatch = upper.match(/^([A-Z&-]{2,14}?)(\d{2,6})(CE|PE)$/);
  if (
    optMatch &&
    (UNDERLYING_MAP[optMatch[1]] || STOCK_FUTURE_MAP[optMatch[1]])
  )
    return optMatch[1];
  const futMatch = upper.match(/^([A-Z&-]{2,14}?)(?:\d{2}[A-Z]{3})?FUT$/);
  if (
    futMatch &&
    (UNDERLYING_MAP[futMatch[1]] || STOCK_FUTURE_MAP[futMatch[1]])
  )
    return futMatch[1];
  if (UNDERLYING_MAP[upper] || STOCK_FUTURE_MAP[upper]) return upper;
  return "NIFTY";
}
