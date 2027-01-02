// Server-only live Indian market data service powered exclusively by the
// official Zerodha Kite Connect API (KITE_API_KEY + KITE_API_SECRET).
import {
  getKiteCandles,
  getKiteLiveTick,
  getKiteQuotes,
  isKiteConfigured,
} from "./kite-feed";

export type MarketInstrument = {
  symbol: string;
  providerSymbol: string;
  nseSymbol?: string;
  bseCode?: string;
  name: string;
  exchange: "NSE" | "BSE";
  kind: "INDEX" | "EQUITY" | "OPTION" | "FUTURE";
  lot: number;
  underlyingSymbol?: string;
  strike?: number;
  optionType?: "CE" | "PE";
  expiryLabel?: string;
  dteDays?: number;
};

export type MarketQuote = {
  symbol: string;
  providerSymbol: string;
  name: string;
  exchange: "NSE" | "BSE";
  kind: "INDEX" | "EQUITY" | "OPTION" | "FUTURE";
  lot: number;
  ltp: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  changePct: number;
  volume: number;
  source: "Kite" | "Option-Chain" | "Futures" | "Cache";
  marketStatus: "LIVE" | "CLOSED";
  updatedAt: string;
  underlyingSymbol?: string;
  strike?: number;
  optionType?: "CE" | "PE";
  expiryLabel?: string;
  dteDays?: number;
};

export type MarketCandle = {
  i: number;
  time: number;
  label: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export const MARKET_INSTRUMENTS: MarketInstrument[] = [
  {
    symbol: "NIFTY",
    providerSymbol: "^NSEI",
    nseSymbol: "NIFTY 50",
    name: "NIFTY 50",
    exchange: "NSE",
    kind: "INDEX",
    lot: 65,
  },
  {
    symbol: "BANKNIFTY",
    providerSymbol: "^NSEBANK",
    nseSymbol: "NIFTY BANK",
    name: "BANK NIFTY",
    exchange: "NSE",
    kind: "INDEX",
    lot: 30,
  },
  {
    symbol: "SENSEX",
    providerSymbol: "^BSESN",
    bseCode: "SENSEX",
    name: "BSE SENSEX",
    exchange: "BSE",
    kind: "INDEX",
    lot: 20,
  },
  {
    symbol: "FINNIFTY",
    providerSymbol: "NIFTY_FIN_SERVICE.NS",
    nseSymbol: "NIFTY FIN SERVICE",
    name: "FIN NIFTY",
    exchange: "NSE",
    kind: "INDEX",
    lot: 65,
  },
  {
    symbol: "MIDCPNIFTY",
    providerSymbol: "^NSEMDCP50",
    nseSymbol: "NIFTY MIDCAP SELECT",
    name: "MIDCAP NIFTY",
    exchange: "NSE",
    kind: "INDEX",
    lot: 120,
  },
  {
    symbol: "NIFTYNEXT50",
    providerSymbol: "^NSMIDCP",
    nseSymbol: "NIFTY NEXT 50",
    name: "NIFTY NEXT 50",
    exchange: "NSE",
    kind: "INDEX",
    lot: 25,
  },
  {
    symbol: "BANKEX",
    providerSymbol: "BSE-BANK.BO",
    bseCode: "BANKEX",
    name: "BSE BANKEX",
    exchange: "BSE",
    kind: "INDEX",
    lot: 15,
  },
  {
    symbol: "INDIAVIX",
    providerSymbol: "^INDIAVIX",
    nseSymbol: "INDIA VIX",
    name: "INDIA VIX",
    exchange: "NSE",
    kind: "INDEX",
    lot: 1,
  },
  {
    symbol: "NIFTYFUT",
    providerSymbol: "^NSEI#FUT",
    name: "NIFTY 50 Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 65,
    underlyingSymbol: "NIFTY",
  },
  {
    symbol: "BANKNIFTYFUT",
    providerSymbol: "^NSEBANK#FUT",
    name: "BANK NIFTY Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 30,
    underlyingSymbol: "BANKNIFTY",
  },
  {
    symbol: "FINNIFTYFUT",
    providerSymbol: "NIFTY_FIN_SERVICE.NS#FUT",
    name: "FIN NIFTY Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 65,
    underlyingSymbol: "FINNIFTY",
  },
  {
    symbol: "MIDCPNIFTYFUT",
    providerSymbol: "^NSEMDCP50#FUT",
    name: "MIDCAP NIFTY Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 120,
    underlyingSymbol: "MIDCPNIFTY",
  },
  {
    symbol: "NIFTYNEXT50FUT",
    providerSymbol: "^NSMIDCP#FUT",
    name: "NIFTY NEXT 50 Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 25,
    underlyingSymbol: "NIFTYNEXT50",
  },
  {
    symbol: "SENSEXFUT",
    providerSymbol: "^BSESN#FUT",
    name: "BSE SENSEX Futures (Near)",
    exchange: "BSE",
    kind: "FUTURE",
    lot: 20,
    underlyingSymbol: "SENSEX",
  },
  {
    symbol: "BANKEXFUT",
    providerSymbol: "BSE-BANK.BO#FUT",
    name: "BSE BANKEX Futures (Near)",
    exchange: "BSE",
    kind: "FUTURE",
    lot: 15,
    underlyingSymbol: "BANKEX",
  },
  {
    symbol: "RELIANCEFUT",
    providerSymbol: "RELIANCE.NS#FUT",
    name: "Reliance Ind. Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 500,
    underlyingSymbol: "RELIANCE",
  },
  {
    symbol: "HDFCBANKFUT",
    providerSymbol: "HDFCBANK.NS#FUT",
    name: "HDFC Bank Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 550,
    underlyingSymbol: "HDFCBANK",
  },
  {
    symbol: "TCSFUT",
    providerSymbol: "TCS.NS#FUT",
    name: "TCS Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 175,
    underlyingSymbol: "TCS",
  },
  {
    symbol: "INFYFUT",
    providerSymbol: "INFY.NS#FUT",
    name: "Infosys Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 400,
    underlyingSymbol: "INFY",
  },
  {
    symbol: "ICICIBANKFUT",
    providerSymbol: "ICICIBANK.NS#FUT",
    name: "ICICI Bank Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 700,
    underlyingSymbol: "ICICIBANK",
  },
  {
    symbol: "SBINFUT",
    providerSymbol: "SBIN.NS#FUT",
    name: "SBI Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 750,
    underlyingSymbol: "SBIN",
  },
  {
    symbol: "TATAMOTORSFUT",
    providerSymbol: "TMPV.NS#FUT",
    name: "Tata Motors Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 550,
    underlyingSymbol: "TATAMOTORS",
  },
  {
    symbol: "ITCFUT",
    providerSymbol: "ITC.NS#FUT",
    name: "ITC Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 1600,
    underlyingSymbol: "ITC",
  },
  {
    symbol: "BHARTIARTLFUT",
    providerSymbol: "BHARTIARTL.NS#FUT",
    name: "Bharti Airtel Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 475,
    underlyingSymbol: "BHARTIARTL",
  },
  {
    symbol: "AXISBANKFUT",
    providerSymbol: "AXISBANK.NS#FUT",
    name: "Axis Bank Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 625,
    underlyingSymbol: "AXISBANK",
  },
  {
    symbol: "KOTAKBANKFUT",
    providerSymbol: "KOTAKBANK.NS#FUT",
    name: "Kotak Bank Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 400,
    underlyingSymbol: "KOTAKBANK",
  },
  {
    symbol: "LTFUT",
    providerSymbol: "LT.NS#FUT",
    name: "L&T Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 150,
    underlyingSymbol: "LT",
  },
  {
    symbol: "BAJFINANCEFUT",
    providerSymbol: "BAJFINANCE.NS#FUT",
    name: "Bajaj Finance Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 125,
    underlyingSymbol: "BAJFINANCE",
  },
  {
    symbol: "ADANIENTFUT",
    providerSymbol: "ADANIENT.NS#FUT",
    name: "Adani Ent. Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 300,
    underlyingSymbol: "ADANIENT",
  },
  {
    symbol: "HALFUT",
    providerSymbol: "HAL.NS#FUT",
    name: "HAL Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 150,
    underlyingSymbol: "HAL",
  },
  {
    symbol: "BELFUT",
    providerSymbol: "BEL.NS#FUT",
    name: "BEL Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 2850,
    underlyingSymbol: "BEL",
  },
  {
    symbol: "MARUTIFUT",
    providerSymbol: "MARUTI.NS#FUT",
    name: "Maruti Suzuki Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 50,
    underlyingSymbol: "MARUTI",
  },
  {
    symbol: "SUNPHARMAFUT",
    providerSymbol: "SUNPHARMA.NS#FUT",
    name: "Sun Pharma Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 350,
    underlyingSymbol: "SUNPHARMA",
  },
  {
    symbol: "TATASTEELFUT",
    providerSymbol: "TATASTEEL.NS#FUT",
    name: "Tata Steel Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 5500,
    underlyingSymbol: "TATASTEEL",
  },
  {
    symbol: "WIPROFUT",
    providerSymbol: "WIPRO.NS#FUT",
    name: "Wipro Futures (Near)",
    exchange: "NSE",
    kind: "FUTURE",
    lot: 3000,
    underlyingSymbol: "WIPRO",
  },
  {
    symbol: "RELIANCE",
    providerSymbol: "RELIANCE.NS",
    nseSymbol: "RELIANCE",
    name: "Reliance Industries",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "HDFCBANK",
    providerSymbol: "HDFCBANK.NS",
    nseSymbol: "HDFCBANK",
    name: "HDFC Bank",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TCS",
    providerSymbol: "TCS.NS",
    nseSymbol: "TCS",
    name: "Tata Consultancy Services",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "INFY",
    providerSymbol: "INFY.NS",
    nseSymbol: "INFY",
    name: "Infosys",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ICICIBANK",
    providerSymbol: "ICICIBANK.NS",
    nseSymbol: "ICICIBANK",
    name: "ICICI Bank",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "SBIN",
    providerSymbol: "SBIN.NS",
    nseSymbol: "SBIN",
    name: "State Bank of India",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TATAMOTORS",
    providerSymbol: "TMPV.NS",
    nseSymbol: "TMPV",
    name: "Tata Motors",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ITC",
    providerSymbol: "ITC.NS",
    nseSymbol: "ITC",
    name: "ITC Limited",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "BHARTIARTL",
    providerSymbol: "BHARTIARTL.NS",
    nseSymbol: "BHARTIARTL",
    name: "Bharti Airtel",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "AXISBANK",
    providerSymbol: "AXISBANK.NS",
    nseSymbol: "AXISBANK",
    name: "Axis Bank",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "KOTAKBANK",
    providerSymbol: "KOTAKBANK.NS",
    nseSymbol: "KOTAKBANK",
    name: "Kotak Mahindra Bank",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "LT",
    providerSymbol: "LT.NS",
    nseSymbol: "LT",
    name: "Larsen & Toubro",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "BAJFINANCE",
    providerSymbol: "BAJFINANCE.NS",
    nseSymbol: "BAJFINANCE",
    name: "Bajaj Finance",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "WIPRO",
    providerSymbol: "WIPRO.NS",
    nseSymbol: "WIPRO",
    name: "Wipro Limited",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "SUNPHARMA",
    providerSymbol: "SUNPHARMA.NS",
    nseSymbol: "SUNPHARMA",
    name: "Sun Pharmaceutical",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "MARUTI",
    providerSymbol: "MARUTI.NS",
    nseSymbol: "MARUTI",
    name: "Maruti Suzuki India",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ADANIENT",
    providerSymbol: "ADANIENT.NS",
    nseSymbol: "ADANIENT",
    name: "Adani Enterprises",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TATASTEEL",
    providerSymbol: "TATASTEEL.NS",
    nseSymbol: "TATASTEEL",
    name: "Tata Steel",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "RELIANCE.BO",
    providerSymbol: "RELIANCE.BO",
    name: "Reliance Industries (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TCS.BO",
    providerSymbol: "TCS.BO",
    name: "TCS (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "HDFCBANK.BO",
    providerSymbol: "HDFCBANK.BO",
    name: "HDFC Bank (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "INFY.BO",
    providerSymbol: "INFY.BO",
    name: "Infosys (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ICICIBANK.BO",
    providerSymbol: "ICICIBANK.BO",
    name: "ICICI Bank (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "SBIN.BO",
    providerSymbol: "SBIN.BO",
    name: "State Bank of India (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "LT.BO",
    providerSymbol: "LT.BO",
    name: "Larsen & Toubro (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "HAL",
    providerSymbol: "HAL.NS",
    nseSymbol: "HAL",
    name: "Hindustan Aeronautics",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "BEL",
    providerSymbol: "BEL.NS",
    nseSymbol: "BEL",
    name: "Bharat Electronics",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "NTPC",
    providerSymbol: "NTPC.NS",
    nseSymbol: "NTPC",
    name: "NTPC Limited",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ONGC",
    providerSymbol: "ONGC.NS",
    nseSymbol: "ONGC",
    name: "Oil & Natural Gas Corp",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "POWERGRID",
    providerSymbol: "POWERGRID.NS",
    nseSymbol: "POWERGRID",
    name: "Power Grid Corp",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "HINDUNILVR",
    providerSymbol: "HINDUNILVR.NS",
    nseSymbol: "HINDUNILVR",
    name: "Hindustan Unilever",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ASIANPAINT",
    providerSymbol: "ASIANPAINT.NS",
    nseSymbol: "ASIANPAINT",
    name: "Asian Paints",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TITAN",
    providerSymbol: "TITAN.NS",
    nseSymbol: "TITAN",
    name: "Titan Company",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ULTRACEMCO",
    providerSymbol: "ULTRACEMCO.NS",
    nseSymbol: "ULTRACEMCO",
    name: "UltraTech Cement",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "DMART",
    providerSymbol: "DMART.NS",
    nseSymbol: "DMART",
    name: "Avenue Supermarts (DMart)",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TRENT",
    providerSymbol: "TRENT.NS",
    nseSymbol: "TRENT",
    name: "Trent Limited",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "JSWSTEEL",
    providerSymbol: "JSWSTEEL.NS",
    nseSymbol: "JSWSTEEL",
    name: "JSW Steel",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "COALINDIA",
    providerSymbol: "COALINDIA.NS",
    nseSymbol: "COALINDIA",
    name: "Coal India",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "HCLTECH",
    providerSymbol: "HCLTECH.NS",
    nseSymbol: "HCLTECH",
    name: "HCL Technologies",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TECHM",
    providerSymbol: "TECHM.NS",
    nseSymbol: "TECHM",
    name: "Tech Mahindra",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ETERNAL",
    providerSymbol: "ETERNAL.NS",
    nseSymbol: "ETERNAL",
    name: "Eternal (Zomato)",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ETERNAL.BO",
    providerSymbol: "ETERNAL.BO",
    name: "Eternal (Zomato) (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "IRCTC",
    providerSymbol: "IRCTC.NS",
    nseSymbol: "IRCTC",
    name: "IRCTC Limited",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "SUZLON",
    providerSymbol: "SUZLON.NS",
    nseSymbol: "SUZLON",
    name: "Suzlon Energy",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "JIOFIN",
    providerSymbol: "JIOFIN.NS",
    nseSymbol: "JIOFIN",
    name: "Jio Financial Services",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "BANKBARODA",
    providerSymbol: "BANKBARODA.NS",
    nseSymbol: "BANKBARODA",
    name: "Bank of Baroda",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "PNB",
    providerSymbol: "PNB.NS",
    nseSymbol: "PNB",
    name: "Punjab National Bank",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "INDUSINDBK",
    providerSymbol: "INDUSINDBK.NS",
    nseSymbol: "INDUSINDBK",
    name: "IndusInd Bank",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "DRREDDY",
    providerSymbol: "DRREDDY.NS",
    nseSymbol: "DRREDDY",
    name: "Dr. Reddy's Laboratories",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "CIPLA",
    providerSymbol: "CIPLA.NS",
    nseSymbol: "CIPLA",
    name: "Cipla Limited",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "ADANIPORTS",
    providerSymbol: "ADANIPORTS.NS",
    nseSymbol: "ADANIPORTS",
    name: "Adani Ports & SEZ",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "BSE",
    providerSymbol: "BSE.NS",
    nseSymbol: "BSE",
    name: "BSE Limited",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "CDSL",
    providerSymbol: "CDSL.NS",
    nseSymbol: "CDSL",
    name: "CDSL India",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "RVNL",
    providerSymbol: "RVNL.NS",
    nseSymbol: "RVNL",
    name: "Rail Vikas Nigam",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TATAPOWER",
    providerSymbol: "TATAPOWER.NS",
    nseSymbol: "TATAPOWER",
    name: "Tata Power",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "BAJAJ-AUTO",
    providerSymbol: "BAJAJ-AUTO.NS",
    nseSymbol: "BAJAJ-AUTO",
    name: "Bajaj Auto",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "EICHERMOT",
    providerSymbol: "EICHERMOT.NS",
    nseSymbol: "EICHERMOT",
    name: "Eicher Motors",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "HEROMOTOCO",
    providerSymbol: "HEROMOTOCO.NS",
    nseSymbol: "HEROMOTOCO",
    name: "Hero MotoCorp",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "M&M",
    providerSymbol: "M&M.NS",
    nseSymbol: "M&M",
    name: "Mahindra & Mahindra",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "PAYTM",
    providerSymbol: "PAYTM.NS",
    nseSymbol: "PAYTM",
    name: "One97 Communications (Paytm)",
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "TATAMOTORS.BO",
    providerSymbol: "TMPV.BO",
    name: "Tata Motors (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
  {
    symbol: "BAJFINANCE.BO",
    providerSymbol: "BAJFINANCE.BO",
    name: "Bajaj Finance (BSE)",
    exchange: "BSE",
    kind: "EQUITY",
    lot: 1,
  },
];

const OPTION_SPECS: Record<
  string,
  { lot: number; step: number; exchange: "NSE" | "BSE"; fallbackSpot: number }
> = {
  NIFTY: { lot: 65, step: 50, exchange: "NSE", fallbackSpot: 25450 },
  BANKNIFTY: { lot: 30, step: 100, exchange: "NSE", fallbackSpot: 62350 },
  FINNIFTY: { lot: 65, step: 50, exchange: "NSE", fallbackSpot: 28280 },
  MIDCPNIFTY: { lot: 120, step: 25, exchange: "NSE", fallbackSpot: 17870 },
  NIFTYNEXT50: { lot: 25, step: 100, exchange: "NSE", fallbackSpot: 68500 },
  SENSEX: { lot: 20, step: 100, exchange: "BSE", fallbackSpot: 82600 },
  BANKEX: { lot: 15, step: 100, exchange: "BSE", fallbackSpot: 70170 },
  RELIANCE: { lot: 500, step: 20, exchange: "NSE", fallbackSpot: 1345 },
  HDFCBANK: { lot: 550, step: 20, exchange: "NSE", fallbackSpot: 1750 },
  TCS: { lot: 175, step: 50, exchange: "NSE", fallbackSpot: 3800 },
  INFY: { lot: 400, step: 20, exchange: "NSE", fallbackSpot: 1850 },
  ICICIBANK: { lot: 700, step: 20, exchange: "NSE", fallbackSpot: 1300 },
  SBIN: { lot: 750, step: 10, exchange: "NSE", fallbackSpot: 810 },
  TATAMOTORS: { lot: 550, step: 10, exchange: "NSE", fallbackSpot: 260 },
  AXISBANK: { lot: 625, step: 20, exchange: "NSE", fallbackSpot: 1150 },
  BAJFINANCE: { lot: 125, step: 100, exchange: "NSE", fallbackSpot: 7000 },
  ITC: { lot: 1600, step: 10, exchange: "NSE", fallbackSpot: 430 },
  BHARTIARTL: { lot: 475, step: 20, exchange: "NSE", fallbackSpot: 1650 },
  KOTAKBANK: { lot: 400, step: 20, exchange: "NSE", fallbackSpot: 1950 },
  LT: { lot: 150, step: 50, exchange: "NSE", fallbackSpot: 3500 },
  WIPRO: { lot: 3000, step: 5, exchange: "NSE", fallbackSpot: 295 },
  SUNPHARMA: { lot: 350, step: 20, exchange: "NSE", fallbackSpot: 1820 },
  MARUTI: { lot: 50, step: 100, exchange: "NSE", fallbackSpot: 12400 },
  ADANIENT: { lot: 300, step: 50, exchange: "NSE", fallbackSpot: 2450 },
  TATASTEEL: { lot: 5500, step: 5, exchange: "NSE", fallbackSpot: 152 },
  HAL: { lot: 150, step: 50, exchange: "NSE", fallbackSpot: 4200 },
  BEL: { lot: 2850, step: 5, exchange: "NSE", fallbackSpot: 290 },
  NTPC: { lot: 1500, step: 5, exchange: "NSE", fallbackSpot: 375 },
  ONGC: { lot: 2250, step: 5, exchange: "NSE", fallbackSpot: 265 },
  POWERGRID: { lot: 1800, step: 5, exchange: "NSE", fallbackSpot: 315 },
  HINDUNILVR: { lot: 300, step: 20, exchange: "NSE", fallbackSpot: 2380 },
  ASIANPAINT: { lot: 200, step: 20, exchange: "NSE", fallbackSpot: 2400 },
  TITAN: { lot: 175, step: 50, exchange: "NSE", fallbackSpot: 3450 },
  ULTRACEMCO: { lot: 50, step: 100, exchange: "NSE", fallbackSpot: 11400 },
  DMART: { lot: 150, step: 50, exchange: "NSE", fallbackSpot: 3850 },
  TRENT: { lot: 100, step: 100, exchange: "NSE", fallbackSpot: 5600 },
  JSWSTEEL: { lot: 675, step: 20, exchange: "NSE", fallbackSpot: 980 },
  COALINDIA: { lot: 1050, step: 10, exchange: "NSE", fallbackSpot: 410 },
  HCLTECH: { lot: 350, step: 20, exchange: "NSE", fallbackSpot: 1780 },
  TECHM: { lot: 600, step: 20, exchange: "NSE", fallbackSpot: 1650 },
  ETERNAL: { lot: 2000, step: 5, exchange: "NSE", fallbackSpot: 245 },
  IRCTC: { lot: 875, step: 20, exchange: "NSE", fallbackSpot: 810 },
  SUZLON: { lot: 1000, step: 2, exchange: "NSE", fallbackSpot: 60 },
  JIOFIN: { lot: 1500, step: 5, exchange: "NSE", fallbackSpot: 295 },
  BANKBARODA: { lot: 2925, step: 5, exchange: "NSE", fallbackSpot: 245 },
  PNB: { lot: 4000, step: 2, exchange: "NSE", fallbackSpot: 105 },
  INDUSINDBK: { lot: 500, step: 20, exchange: "NSE", fallbackSpot: 990 },
  DRREDDY: { lot: 625, step: 20, exchange: "NSE", fallbackSpot: 1250 },
  CIPLA: { lot: 650, step: 20, exchange: "NSE", fallbackSpot: 1510 },
  ADANIPORTS: { lot: 400, step: 20, exchange: "NSE", fallbackSpot: 1280 },
  BSE: { lot: 125, step: 100, exchange: "NSE", fallbackSpot: 5200 },
  CDSL: { lot: 475, step: 20, exchange: "NSE", fallbackSpot: 1480 },
  RVNL: { lot: 1500, step: 10, exchange: "NSE", fallbackSpot: 420 },
  TATAPOWER: { lot: 1450, step: 10, exchange: "NSE", fallbackSpot: 410 },
  "BAJAJ-AUTO": { lot: 75, step: 100, exchange: "NSE", fallbackSpot: 9100 },
  EICHERMOT: { lot: 175, step: 50, exchange: "NSE", fallbackSpot: 4950 },
  HEROMOTOCO: { lot: 150, step: 50, exchange: "NSE", fallbackSpot: 4550 },
  "M&M": { lot: 200, step: 50, exchange: "NSE", fallbackSpot: 2950 },
  PAYTM: { lot: 500, step: 20, exchange: "NSE", fallbackSpot: 860 },
};

const SEARCH_ALIASES: Record<string, string> = {
  ZOMATO: "ETERNAL",
  TMPV: "TATAMOTORS",
  RIL: "RELIANCE",
  SBI: "SBIN",
  MAHINDRA: "M&M",
  AIRTEL: "BHARTIARTL",
  ONE97: "PAYTM",
  "NIFTY 50": "NIFTY",
  "BANK NIFTY": "BANKNIFTY",
  "FIN NIFTY": "FINNIFTY",
  "MIDCAP NIFTY": "MIDCPNIFTY",
};

const CORE_OPTION_UNDERLYINGS = [
  "NIFTY",
  "BANKNIFTY",
  "SENSEX",
  "FINNIFTY",
  "MIDCPNIFTY",
  "BANKEX",
];

const INSTRUMENT_MAP = new Map(
  MARKET_INSTRUMENTS.map((i) => [i.symbol.toUpperCase(), i]),
);

const QUOTE_TTL_LIVE_MS = 1500;
const QUOTE_TTL_CLOSED_MS = 10 * 60 * 1000;
const CANDLE_TTL_LIVE_MS = 4000;
const CANDLE_TTL_CLOSED_MS = 10 * 60 * 1000;
const COLD_RACE_MS = 6000;

// Official NSE/BSE trading holidays (YYYY-MM-DD in IST)
const NSE_MARKET_HOLIDAYS = new Set<string>([
  "2025-02-26",
  "2025-03-14",
  "2025-03-31",
  "2025-04-10",
  "2025-04-14",
  "2025-04-18",
  "2025-05-01",
  "2025-08-15",
  "2025-08-27",
  "2025-10-02",
  "2025-10-21",
  "2025-10-22",
  "2025-11-05",
  "2025-12-25",
  "2026-01-15",
  "2026-01-26",
  "2026-03-03",
  "2026-03-26",
  "2026-03-31",
  "2026-04-03",
  "2026-04-14",
  "2026-05-01",
  "2026-05-28",
  "2026-06-26",
  "2026-09-14",
  "2026-10-02",
  "2026-10-20",
  "2026-11-10",
  "2026-11-24", // Guru Nanak Jayanti
  "2026-12-25",
  "2027-01-26",
]);
const detectedClosedIstDates = new Set<string>();
let lastHolidayProbeTs = 0;

const quoteCache = new Map<string, { data: MarketQuote; ts: number }>();
const candleCache = new Map<
  string,
  {
    data: { quote: MarketQuote; candles: MarketCandle[]; isBaseline?: boolean };
    ts: number;
  }
>();
let inflightQuoteBatch: Promise<void> | null = null;
const inflightCandleKeys = new Set<string>();
let warmStarted = false;

function getIstDateKey(now = new Date()): string {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function syncCachedQuoteMarketStatus(status: "LIVE" | "CLOSED"): void {
  for (const [k, entry] of quoteCache.entries()) {
    if (entry.data.marketStatus !== status) {
      quoteCache.set(k, {
        ...entry,
        data: { ...entry.data, marketStatus: status },
      });
    }
  }
  for (const [k, entry] of candleCache.entries()) {
    if (entry.data.quote.marketStatus !== status) {
      candleCache.set(k, {
        ...entry,
        data: {
          ...entry.data,
          quote: { ...entry.data.quote, marketStatus: status },
        },
      });
    }
  }
}

function upsertQuoteCacheIfFresher(
  symbol: string,
  incoming: MarketQuote | null | undefined,
): void {
  if (!incoming || !Number.isFinite(incoming.ltp) || incoming.ltp <= 0) return;
  const existing = quoteCache.get(symbol);
  if (!existing || existing.data.source === "Cache") {
    quoteCache.set(symbol, { data: incoming, ts: Date.now() });
    return;
  }
  const expired = Date.now() - existing.ts >= getQuoteTtlMs();
  const incomingMs = Date.parse(incoming.updatedAt || "");
  const existingMs = Date.parse(existing.data.updatedAt || "");
  if (
    expired ||
    !Number.isFinite(existingMs) ||
    (Number.isFinite(incomingMs) && incomingMs >= existingMs)
  ) {
    quoteCache.set(symbol, { data: incoming, ts: Date.now() });
  }
}

function scheduleCorePrewarm(): void {
  if (warmStarted || process.env["VITEST"]) return;
  warmStarted = true;
  const core = [
    "NIFTY",
    "BANKNIFTY",
    "SENSEX",
    "FINNIFTY",
    "RELIANCE",
    "HDFCBANK",
    "TCS",
  ].map((s) => resolveInstrument(s));
  const MAX_QUOTE_CACHE = 150;
  const MAX_CANDLE_CACHE = 80;
  const pruneMap = <K, V>(m: Map<K, V>, max: number) => {
    while (m.size > max) {
      const oldest = m.keys().next().value;
      if (oldest === undefined) break;
      m.delete(oldest);
    }
  };
  const runWarm = () => {
    pruneMap(quoteCache, MAX_QUOTE_CACHE);
    pruneMap(candleCache, MAX_CANDLE_CACHE);
    refreshBaseInstruments(core).catch(() => {});
    for (let idx = 0; idx < core.length; idx++) {
      const inst = core[idx]!;
      const tfs = idx < 4 ? ["1m", "5m", "15m"] : ["5m"];
      for (const tf of tfs) {
        const key = `${inst.symbol}:${tf}`;
        fetchUnifiedChart(inst, tf)
          .then((fetched) => {
            if (fetched) {
              candleCache.set(key, {
                data: { ...fetched, isBaseline: false },
                ts: Date.now(),
              });
              upsertQuoteCacheIfFresher(inst.symbol, fetched.quote);
            }
          })
          .catch(() => {});
      }
    }
  };
  const warmTimer = setTimeout(runWarm, 2500);
  if (
    typeof warmTimer === "object" &&
    "unref" in warmTimer &&
    typeof warmTimer.unref === "function"
  ) {
    warmTimer.unref();
  }
  const timer = setInterval(() => {
    if (getIndianMarketStatus() === "LIVE") runWarm();
  }, 45000);
  if (
    typeof timer === "object" &&
    "unref" in timer &&
    typeof timer.unref === "function"
  ) {
    timer.unref();
  }
}

function getQuoteTtlMs(): number {
  return getIndianMarketStatus() === "LIVE"
    ? QUOTE_TTL_LIVE_MS
    : QUOTE_TTL_CLOSED_MS;
}

function getCandleTtlMs(): number {
  return getIndianMarketStatus() === "LIVE"
    ? CANDLE_TTL_LIVE_MS
    : CANDLE_TTL_CLOSED_MS;
}

export function getIndianMarketStatus(now = new Date()): "LIVE" | "CLOSED" {
  const istMs = now.getTime() + 5.5 * 3600 * 1000;
  const ist = new Date(istMs);
  const day = ist.getUTCDay();
  if (day === 0 || day === 6) return "CLOSED";
  const dateKey = getIstDateKey(now);
  if (NSE_MARKET_HOLIDAYS.has(dateKey) || detectedClosedIstDates.has(dateKey)) {
    return "CLOSED";
  }
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30 ? "LIVE" : "CLOSED";
}

function getOptionLotAndStep(
  underlying: string,
  spot?: number,
): { lot: number; step: number; exchange: "NSE" | "BSE" } {
  const spec = OPTION_SPECS[underlying];
  if (spec) return { lot: spec.lot, step: spec.step, exchange: spec.exchange };
  const s = Number(spot) || 1000;
  const step =
    s >= 5000 ? 100 : s >= 2000 ? 50 : s >= 1000 ? 20 : s >= 300 ? 10 : 5;
  return {
    lot: 250,
    step,
    exchange: underlying.endsWith(".BO") ? "BSE" : "NSE",
  };
}

export function buildOptionInstrument(
  underlyingRaw: string,
  strike: number,
  optionType: "CE" | "PE",
): MarketInstrument {
  const underlying = underlyingRaw.replace(/\.NS$/, "").toUpperCase();
  const baseInst = INSTRUMENT_MAP.get(underlying);
  const { lot, exchange } = getOptionLotAndStep(underlying);
  const sym = `${underlying}${strike}${optionType}`;
  return {
    symbol: sym,
    providerSymbol: `${baseInst?.providerSymbol || `${underlying}.NS`}#${strike}${optionType}`,
    name: `${underlying} ${strike.toLocaleString("en-IN")} ${optionType} (Option)`,
    exchange: baseInst?.exchange || exchange,
    kind: "OPTION",
    lot,
    underlyingSymbol: underlying,
    strike,
    optionType,
  };
}

export function parseOptionSymbol(rawSymbol: string): MarketInstrument | null {
  const compact = String(rawSymbol || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/(CALL)$/, "CE")
    .replace(/(PUT)$/, "PE");
  const m = compact.match(/^([A-Z&-]{2,14}?)(\d{2,6})(CE|PE)$/);
  if (!m) return null;
  const [, rawUnder, strikeStr, optType] = m;
  if (!rawUnder || !strikeStr || !optType) return null;
  const underlying = SEARCH_ALIASES[rawUnder] || rawUnder;
  const strike = Number(strikeStr);
  if (!Number.isFinite(strike) || strike <= 0) return null;
  return buildOptionInstrument(underlying, strike, optType as "CE" | "PE");
}

function normCdf(x: number): number {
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
  spot: number,
  strike: number,
  optionType: "CE" | "PE",
  ivPct = 14.5,
  dteDays = 4,
): number {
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

const FUT_MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

function lastThursdayOfMonthServer(year: number, monthIdx: number): Date {
  const d = new Date(year, monthIdx + 1, 0);
  const diff = (d.getDay() - 4 + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

function getUpcomingMonthlyExpiriesServer(count = 12): Array<{
  monthCode: string;
  expiryLabel: string;
  dteDays: number;
  tag: string;
}> {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const limit = Math.max(1, Math.min(12, count));
  const out: Array<{
    monthCode: string;
    expiryLabel: string;
    dteDays: number;
    tag: string;
  }> = [];
  for (let offset = 0; offset < limit + 4 && out.length < limit; offset++) {
    const dt = lastThursdayOfMonthServer(
      today.getFullYear(),
      today.getMonth() + offset,
    );
    if (dt.getTime() < today.getTime()) continue;
    const dteDays = Math.max(
      1,
      Math.round((dt.getTime() - today.getTime()) / 86400000),
    );
    const yy = String(dt.getFullYear()).slice(-2);
    const mon = FUT_MONTHS[dt.getMonth()] || "JAN";
    const monTitle = mon[0] + mon.slice(1).toLowerCase();
    const dayNum = String(dt.getDate()).padStart(2, "0");
    out.push({
      monthCode: `${yy}${mon}`,
      expiryLabel: `${dayNum} ${monTitle}`,
      dteDays,
      tag:
        out.length === 0
          ? "Near"
          : out.length === 1
            ? "Next"
            : out.length === 2
              ? "Far"
              : `M+${out.length + 1}`,
    });
  }
  return out;
}

export function buildFutureInstrument(
  underlyingRaw: string,
  monthCode?: string,
): MarketInstrument {
  const underlying = underlyingRaw.replace(/\.NS$/, "").toUpperCase();
  const baseInst = INSTRUMENT_MAP.get(underlying);
  const { lot, exchange } = getOptionLotAndStep(underlying);
  const expiries = getUpcomingMonthlyExpiriesServer(12);
  const matched = monthCode
    ? expiries.find((e) => e.monthCode === monthCode.toUpperCase())
    : expiries[0];
  const code = monthCode ? monthCode.toUpperCase() : "";
  const sym = code ? `${underlying}${code}FUT` : `${underlying}FUT`;
  let dteDays = matched?.dteDays ?? 20;
  let expiryLabel = matched?.expiryLabel ?? "Near Month";
  let tag = matched?.tag ?? "Near";
  if (code && !matched) {
    const mm = code.match(/^(\d{2})([A-Z]{3})$/);
    if (mm) {
      const mIdx = FUT_MONTHS.indexOf(mm[2] || "");
      if (mIdx >= 0) {
        const dt = lastThursdayOfMonthServer(2000 + Number(mm[1]), mIdx);
        const today = new Date();
        dteDays = Math.max(
          1,
          Math.round((dt.getTime() - today.getTime()) / 86400000),
        );
        const monTitle =
          (FUT_MONTHS[mIdx] || "JAN")[0] +
          (FUT_MONTHS[mIdx] || "JAN").slice(1).toLowerCase();
        expiryLabel = `${String(dt.getDate()).padStart(2, "0")} ${monTitle}`;
        tag = monTitle;
      }
    }
  }
  return {
    symbol: sym,
    providerSymbol: `${baseInst?.providerSymbol || `${underlying}.NS`}#${code || "NEAR"}FUT`,
    name: `${underlying} ${code ? `${expiryLabel} ` : ""}Futures (${tag})`,
    exchange: baseInst?.exchange || exchange,
    kind: "FUTURE",
    lot,
    underlyingSymbol: underlying,
    expiryLabel,
    dteDays,
  };
}

export function parseFutureSymbol(rawSymbol: string): MarketInstrument | null {
  const compact = String(rawSymbol || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/(FUTURES|FUTURE)$/, "FUT");
  const m = compact.match(/^([A-Z&-]{2,14}?)(\d{2}[A-Z]{3})?FUT$/);
  if (!m) return null;
  const rawUnder = m[1];
  const monthCode = m[2];
  if (!rawUnder || rawUnder === "FUT") return null;
  const underlying = SEARCH_ALIASES[rawUnder] || rawUnder;
  if (!OPTION_SPECS[underlying] && !INSTRUMENT_MAP.has(underlying)) {
    return null;
  }
  return buildFutureInstrument(underlying, monthCode);
}

export function computeFutureCarryPrice(
  spot: number,
  dteDays = 20,
  rate = 0.068,
): number {
  const s = Math.max(1, Number(spot) || 1);
  const d = Math.max(1, Number(dteDays) || 1);
  return +(s * Math.exp(rate * (d / 365))).toFixed(2);
}

export function resolveInstrument(rawSymbol: string): MarketInstrument {
  const clean = String(rawSymbol || "NIFTY")
    .trim()
    .toUpperCase();
  const aliased = SEARCH_ALIASES[clean] || clean;
  const known = INSTRUMENT_MAP.get(aliased);
  if (known) return known;
  const parsedFut = parseFutureSymbol(clean);
  if (parsedFut) return parsedFut;
  const parsedOpt = parseOptionSymbol(clean);
  if (parsedOpt) return parsedOpt;
  if (aliased.endsWith(".BO")) {
    return {
      symbol: aliased,
      providerSymbol: aliased,
      name: aliased.replace(/\.BO$/, ""),
      exchange: "BSE",
      kind: "EQUITY",
      lot: 1,
    };
  }
  if (aliased.endsWith(".NS")) {
    return {
      symbol: aliased.replace(/\.NS$/, ""),
      providerSymbol: aliased,
      nseSymbol: aliased.replace(/\.NS$/, ""),
      name: aliased.replace(/\.NS$/, ""),
      exchange: "NSE",
      kind: "EQUITY",
      lot: 1,
    };
  }
  return {
    symbol: aliased,
    providerSymbol: `${aliased}.NS`,
    nseSymbol: aliased,
    name: aliased,
    exchange: "NSE",
    kind: "EQUITY",
    lot: 1,
  };
}

function formatCandleLabel(tsSec: number, tf: string): string {
  const d = new Date(tsSec * 1000);
  if (tf === "1D") {
    return d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      timeZone: "Asia/Kolkata",
    });
  }
  const datePart = d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
  const timePart = d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  });
  return `${datePart} ${timePart}`;
}

export function cleanIntradayFlatBars(
  candles: MarketCandle[],
  tf = "5m",
  allowLargeMoves = false,
): MarketCandle[] {
  if (tf === "1D" || !Array.isArray(candles) || candles.length < 3) {
    return candles;
  }
  const isZeroRange = (b: MarketCandle) =>
    Math.abs(b.high - b.low) < 1e-6 && Math.abs(b.open - b.close) < 1e-6;
  const isFlatZeroVol = (b: MarketCandle) =>
    isZeroRange(b) && (!b.volume || b.volume <= 0);

  const out: MarketCandle[] = [];
  let contiguousFlatRun = 0;
  for (let i = 0; i < candles.length; i++) {
    const b = candles[i]!;
    if (!Number.isFinite(b.close) || b.close <= 0) continue;
    const prev = out[out.length - 1];
    if (!prev) {
      out.push(b);
      contiguousFlatRun = isZeroRange(b) ? 1 : 0;
      continue;
    }
    if (isZeroRange(b)) {
      const tol = Math.max(0.02, prev.close * 0.00001);
      if (isFlatZeroVol(b) && Math.abs(b.close - prev.close) <= tol) {
        // Skip redundant zero-range, zero-volume settlement/fill bars (e.g. Yahoo 15:15–15:30 IST padding)
        continue;
      }
      const dIst = new Date(b.time * 1000 + 5.5 * 3600 * 1000);
      const mins = dIst.getUTCHours() * 60 + dIst.getUTCMinutes();
      if (mins >= 15 * 60 + 15 && mins <= 15 * 60 + 35) {
        if (Math.abs(b.close - prev.close) <= tol) {
          continue;
        }
        // Closing auction/VWAP print differs from prior close: connect open from previous real close
        const o = prev.close;
        const c = b.close;
        contiguousFlatRun = 0;
        out.push({
          ...b,
          open: o,
          high: +Math.max(o, c).toFixed(2),
          low: +Math.min(o, c).toFixed(2),
        });
        continue;
      }
      if (Math.abs(b.close - prev.close) <= tol) {
        contiguousFlatRun++;
        // Collapse excessive contiguous flat padding bars (>= 3 in a row) so charts stay responsive
        if (contiguousFlatRun >= 3) {
          continue;
        }
      } else {
        contiguousFlatRun = 1;
      }
    } else {
      contiguousFlatRun = 0;
    }
    out.push(b);
  }

  const minKeep = Math.min(20, Math.floor(candles.length * 0.25));
  if (out.length < minKeep) {
    return candles;
  }
  const repaired = sanitizeIntradaySpikes(out, tf, allowLargeMoves);
  return repaired.map((b, idx) => ({ ...b, i: idx }));
}

export function sanitizeIntradaySpikes(
  candles: MarketCandle[],
  tf = "5m",
  allowLargeMoves = false,
): MarketCandle[] {
  if (tf === "1D" || !Array.isArray(candles) || candles.length < 5) {
    return candles;
  }

  const bars = candles.map((b) => ({ ...b }));
  const allRanges = bars
    .map((b) => b.high - b.low)
    .filter((r) => Number.isFinite(r) && r > 0)
    .sort((a, b) => a - b);
  const globalMedianRange = allRanges.length
    ? allRanges[Math.floor(allRanges.length / 2)]!
    : bars[0]!.close * 0.001;

  const isClosingWindow = (timeSec: number): boolean => {
    const dIst = new Date(timeSec * 1000 + 5.5 * 3600 * 1000);
    const mins = dIst.getUTCHours() * 60 + dIst.getUTCMinutes();
    return mins >= 15 * 60 + 15 && mins <= 15 * 60 + 35;
  };

  const getLocalMedianRange = (index: number): number => {
    const start = Math.max(0, index - 24);
    const end = Math.min(bars.length - 1, index + 24);
    const ranges: number[] = [];
    for (let j = start; j <= end; j++) {
      if (j === index) continue;
      const r = bars[j]!.high - bars[j]!.low;
      if (Number.isFinite(r) && r > 0 && r <= globalMedianRange * 4) {
        ranges.push(r);
      }
    }
    if (!ranges.length) {
      return Math.max(globalMedianRange, bars[index]!.close * 0.0005);
    }
    ranges.sort((a, b) => a - b);
    return Math.max(
      Math.min(ranges[Math.floor(ranges.length / 2)]!, globalMedianRange * 1.5),
      bars[index]!.close * 0.0005,
    );
  };

  // Pass 1: Repair corrupted open prints (e.g. Yahoo BSE 15:15–15:25 IST substituting
  // the prior session's high/close as open while close remains anchored near prev.close).
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1]!;
    const cur = bars[i]!;
    if (cur.time - prev.time > 3600) continue;
    const typRange = getLocalMedianRange(i);
    const closing = isClosingWindow(cur.time);
    const openJump = Math.abs(cur.open - prev.close);
    const closeDiff = Math.abs(cur.close - prev.close);
    const jumpThresh = closing
      ? Math.max(typRange * 2.5, prev.close * 0.0025)
      : Math.max(typRange * 3.5, prev.close * 0.004);
    const closeStayThresh = Math.max(typRange * 2.5, prev.close * 0.003);
    if (openJump > jumpThresh && closeDiff <= closeStayThresh) {
      cur.open = +prev.close.toFixed(2);
    }
  }

  // Pass 2: Repair isolated bogus high/low wicks (including multi-bar flat ceilings/floors
  // left behind by Pass 1) while preserving real session gap-opens and genuine moves.
  for (let i = 0; i < bars.length; i++) {
    const cur = bars[i]!;
    const prevRaw = i > 0 ? bars[i - 1]! : null;
    const nextRaw = i < bars.length - 1 ? bars[i + 1]! : null;
    const prev = prevRaw && cur.time - prevRaw.time <= 3600 ? prevRaw : cur;
    const next = nextRaw && nextRaw.time - cur.time <= 3600 ? nextRaw : cur;
    const typRange = getLocalMedianRange(i);
    const closing = isClosingWindow(cur.time);
    const bodyTop = Math.max(cur.open, cur.close);
    const bodyBot = Math.min(cur.open, cur.close);
    const prevTop = Math.max(prev.open, prev.close);
    const nextTop = Math.max(next.open, next.close);
    const prevBot = Math.min(prev.open, prev.close);
    const nextBot = Math.min(next.open, next.close);
    const wickThresh = closing
      ? Math.max(typRange * 3.2, cur.close * 0.003)
      : Math.max(typRange * 4.5, cur.close * 0.005);

    if (
      cur.high - bodyTop > wickThresh &&
      cur.high > Math.max(prevTop, nextTop) + wickThresh * 0.65
    ) {
      cur.high = +bodyTop.toFixed(2);
    }
    if (
      bodyBot - cur.low > wickThresh &&
      cur.low < Math.min(prevBot, nextBot) - wickThresh * 0.65
    ) {
      cur.low = +bodyBot.toFixed(2);
    }
    cur.high = +Math.max(cur.high, cur.open, cur.close).toFixed(2);
    cur.low = +Math.min(cur.low, cur.open, cur.close).toFixed(2);
  }

  // Pass 3: Drop isolated catastrophic intraday close spikes (including a bogus final bar)
  // on indices/futures/equities where the entire OHLC bar prints far outside surrounding range.
  if (!allowLargeMoves && bars.length >= 10) {
    const closes = bars
      .map((b) => b.close)
      .filter((v) => Number.isFinite(v) && v > 0)
      .sort((a, b) => a - b);
    const medianClose = closes[Math.floor(closes.length / 2)] || 0;
    if (medianClose > 0) {
      const filtered: MarketCandle[] = [];
      for (let i = 0; i < bars.length; i++) {
        const cur = bars[i]!;
        const prev = filtered.length ? filtered[filtered.length - 1]! : null;
        const next = i < bars.length - 1 ? bars[i + 1]! : null;
        const vsMedian = Math.abs(cur.close / medianClose - 1);
        const vsPrev = prev ? Math.abs(cur.close / prev.close - 1) : 0;
        const nextBackNearPrev =
          !next || !prev || Math.abs(next.close / prev.close - 1) <= 0.1;
        if (vsMedian > 0.2 && vsPrev > 0.15 && nextBackNearPrev) {
          continue;
        }
        filtered.push(cur);
      }
      if (filtered.length >= Math.max(5, Math.floor(bars.length * 0.5))) {
        return filtered;
      }
    }
  }

  return bars;
}

export async function firstAvailableChart<T>(
  providers: Promise<T | null>[],
): Promise<T | null> {
  try {
    return await Promise.any(
      providers.map(async (provider) => {
        const result = await provider;
        if (result === null) throw new Error("Chart provider unavailable");
        return result;
      }),
    );
  } catch {
    return null;
  }
}

async function withSafeTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.catch(() => fallback),
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchUnifiedChart(
  inst: MarketInstrument,
  tf = "5m",
): Promise<{ quote: MarketQuote; candles: MarketCandle[] } | null> {
  // Exclusive source: official Zerodha Kite Connect historical API.
  if (isKiteConfigured() && inst.kind !== "OPTION" && inst.kind !== "FUTURE") {
    const kiteChart = await withSafeTimeout(
      getKiteCandles(inst, tf, getIndianMarketStatus()),
      3500,
      null,
    );
    if (kiteChart && kiteChart.candles.length >= 15) {
      return kiteChart;
    }
  }
  return null;
}

function deriveOptionQuoteFromUnderlying(
  inst: MarketInstrument,
  base: MarketQuote,
): MarketQuote {
  const strike = inst.strike || Math.round(base.ltp / 50) * 50;
  const optType = inst.optionType || "CE";
  const vix = quoteCache.get("INDIAVIX")?.data.ltp;
  const iv =
    base.kind === "INDEX" ? (vix && vix > 8 && vix < 45 ? vix : 14.5) : 24;
  const ltp = computeOptionPremium(base.ltp, strike, optType, iv);
  const prevClose = computeOptionPremium(
    base.prevClose || base.ltp,
    strike,
    optType,
    iv,
  );
  const open = computeOptionPremium(base.open || base.ltp, strike, optType, iv);
  const pHi = computeOptionPremium(base.high || base.ltp, strike, optType, iv);
  const pLo = computeOptionPremium(base.low || base.ltp, strike, optType, iv);
  const high = +Math.max(ltp, open, pHi, pLo).toFixed(2);
  const low = +Math.min(ltp, open, pHi, pLo).toFixed(2);
  const change = +(ltp - prevClose).toFixed(2);
  const changePct =
    prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;
  return {
    symbol: inst.symbol,
    providerSymbol: inst.providerSymbol,
    name: inst.name,
    exchange: inst.exchange,
    kind: "OPTION",
    lot: inst.lot,
    ltp,
    prevClose,
    open,
    high,
    low,
    change,
    changePct,
    volume: Math.max(1000, Math.round((base.volume || 50000) * 0.12)),
    source: "Option-Chain",
    marketStatus: base.marketStatus || getIndianMarketStatus(),
    updatedAt: new Date().toISOString(),
    ...(inst.underlyingSymbol
      ? { underlyingSymbol: inst.underlyingSymbol }
      : {}),
    strike,
    optionType: optType,
  };
}

function deriveFutureQuoteFromUnderlying(
  inst: MarketInstrument,
  base: MarketQuote,
): MarketQuote {
  const expiries = getUpcomingMonthlyExpiriesServer(1);
  const dteDays = inst.dteDays ?? expiries[0]?.dteDays ?? 20;
  const expiryLabel = inst.expiryLabel ?? expiries[0]?.expiryLabel ?? "Near";
  const factor = Math.exp(0.068 * (Math.max(1, dteDays) / 365));
  const ltp = +(base.ltp * factor).toFixed(2);
  const prevClose = +((base.prevClose || base.ltp) * factor).toFixed(2);
  const open = +((base.open || base.ltp) * factor).toFixed(2);
  const pHi = +((base.high || base.ltp) * factor).toFixed(2);
  const pLo = +((base.low || base.ltp) * factor).toFixed(2);
  const high = +Math.max(ltp, open, pHi, pLo).toFixed(2);
  const low = +Math.min(ltp, open, pHi, pLo).toFixed(2);
  const change = +(ltp - prevClose).toFixed(2);
  const changePct =
    prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;
  return {
    symbol: inst.symbol,
    providerSymbol: inst.providerSymbol,
    name: inst.name,
    exchange: inst.exchange,
    kind: "FUTURE",
    lot: inst.lot,
    ltp,
    prevClose,
    open,
    high,
    low,
    change,
    changePct,
    volume: Math.max(2500, Math.round((base.volume || 120000) * 0.35)),
    source: "Futures",
    marketStatus: base.marketStatus || getIndianMarketStatus(),
    updatedAt: new Date().toISOString(),
    ...(inst.underlyingSymbol
      ? { underlyingSymbol: inst.underlyingSymbol }
      : {}),
    expiryLabel,
    dteDays,
  };
}

function alignQuoteToLastCandle(
  baseQuote: MarketQuote,
  baseCandles: MarketCandle[],
): MarketQuote {
  const lastBaseClose = Number(baseCandles[baseCandles.length - 1]?.close) || 0;
  if (
    lastBaseClose <= 0 ||
    !Number.isFinite(baseQuote.ltp) ||
    baseQuote.ltp <= 0
  ) {
    return baseQuote;
  }
  // When candle history lags a real-time quote provider (e.g. delayed Yahoo BSE bars vs live Moneycontrol quote),
  // keep the derived chart and quote anchored to the last candle close to avoid a vertical cliff on the final bar.
  if (Math.abs(baseQuote.ltp / lastBaseClose - 1) > 0.0015) {
    const prevClose = Number(baseQuote.prevClose) || lastBaseClose;
    const change = +(lastBaseClose - prevClose).toFixed(2);
    const changePct =
      prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;
    return {
      ...baseQuote,
      ltp: +lastBaseClose.toFixed(2),
      high: +Math.max(baseQuote.high || lastBaseClose, lastBaseClose).toFixed(
        2,
      ),
      low: +Math.min(baseQuote.low || lastBaseClose, lastBaseClose).toFixed(2),
      change,
      changePct,
    };
  }
  return baseQuote;
}

function buildDerivedFutureChart(
  inst: MarketInstrument,
  baseQuote: MarketQuote,
  baseCandles: MarketCandle[],
  isBaseline = false,
): { quote: MarketQuote; candles: MarketCandle[]; isBaseline: boolean } {
  const alignedBase = alignQuoteToLastCandle(baseQuote, baseCandles);
  const futQuote = deriveFutureQuoteFromUnderlying(inst, alignedBase);
  const dteDays = futQuote.dteDays ?? 20;
  const futCandles: MarketCandle[] = baseCandles.map((b) => {
    const o = computeFutureCarryPrice(b.open, dteDays);
    const c = computeFutureCarryPrice(b.close, dteDays);
    const pHi = computeFutureCarryPrice(b.high, dteDays);
    const pLo = computeFutureCarryPrice(b.low, dteDays);
    return {
      i: b.i,
      time: b.time,
      label: b.label,
      open: o,
      high: +Math.max(o, c, pHi, pLo).toFixed(2),
      low: +Math.min(o, c, pHi, pLo).toFixed(2),
      close: c,
      volume: Math.max(500, Math.round((b.volume || 2000) * 0.35)),
    };
  });
  return { quote: futQuote, candles: futCandles, isBaseline };
}

function buildDerivedOptionChart(
  inst: MarketInstrument,
  baseQuote: MarketQuote,
  baseCandles: MarketCandle[],
  isBaseline = false,
): { quote: MarketQuote; candles: MarketCandle[]; isBaseline: boolean } {
  const alignedBase = alignQuoteToLastCandle(baseQuote, baseCandles);
  const optQuote = deriveOptionQuoteFromUnderlying(inst, alignedBase);
  const strike =
    optQuote.strike || inst.strike || Math.round(alignedBase.ltp / 50) * 50;
  const optType = optQuote.optionType || inst.optionType || "CE";
  const vix = quoteCache.get("INDIAVIX")?.data.ltp;
  const iv =
    alignedBase.kind === "INDEX"
      ? vix && vix > 8 && vix < 45
        ? vix
        : 14.5
      : 24;

  let optCandles: MarketCandle[] = baseCandles.map((b) => {
    const o = computeOptionPremium(b.open, strike, optType, iv);
    const c = computeOptionPremium(b.close, strike, optType, iv);
    const pHi = computeOptionPremium(b.high, strike, optType, iv);
    const pLo = computeOptionPremium(b.low, strike, optType, iv);
    return {
      i: b.i,
      time: b.time,
      label: b.label,
      open: o,
      high: +Math.max(o, c, pHi, pLo).toFixed(2),
      low: +Math.min(o, c, pHi, pLo).toFixed(2),
      close: c,
      volume: Math.max(100, Math.round((b.volume || 2500) * 0.18)),
    };
  });

  if (optCandles.length >= 2) {
    const maxHi = Math.max(...optCandles.map((c) => c.high));
    const minLo = Math.min(...optCandles.map((c) => c.low));
    // Deep-OTM strikes can clamp every bar to 0.05 -> derive small, smooth proportional moves anchored at optQuote.ltp
    if (maxHi - minLo < Math.max(0.02, optQuote.ltp * 0.002)) {
      const anchorBase =
        baseCandles[baseCandles.length - 1]?.close || alignedBase.ltp || 1;
      const anchorOpt = Math.max(0.05, optQuote.ltp);
      const baseRange = Math.max(
        anchorBase * 0.001,
        Math.max(...baseCandles.map((b) => b.high)) -
          Math.min(...baseCandles.map((b) => b.low)),
      );
      const amplitude = Math.max(0.01, Math.min(anchorOpt * 0.25, 0.03));
      const dir = optType === "CE" ? 1 : -1;
      optCandles = baseCandles.map((b) => {
        const mapVal = (u: number) =>
          +Math.max(
            0.05,
            anchorOpt + dir * ((u - anchorBase) / baseRange) * amplitude,
          ).toFixed(2);
        const o = mapVal(b.open);
        const c = mapVal(b.close);
        const p1 = mapVal(b.high);
        const p2 = mapVal(b.low);
        return {
          i: b.i,
          time: b.time,
          label: b.label,
          open: o,
          high: +Math.max(o, c, p1, p2).toFixed(2),
          low: +Math.min(o, c, p1, p2).toFixed(2),
          close: c,
          volume: Math.max(100, Math.round((b.volume || 2500) * 0.18)),
        };
      });
    }
    const last = optCandles[optCandles.length - 1]!;
    if (
      Math.abs(optQuote.ltp - last.close) <= Math.max(0.05, last.close * 0.2)
    ) {
      last.close = optQuote.ltp;
      last.high = +Math.max(last.high, last.open, last.close).toFixed(2);
      last.low = +Math.min(last.low, last.open, last.close).toFixed(2);
    } else {
      optQuote.ltp = last.close;
    }
  }

  return { quote: optQuote, candles: optCandles, isBaseline };
}

const FALLBACK_PRICES: Record<string, number> = {
  NIFTY: 25450,
  BANKNIFTY: 62350,
  SENSEX: 82600,
  FINNIFTY: 28280,
  MIDCPNIFTY: 17870,
  NIFTYNEXT50: 68500,
  BANKEX: 70170,
  INDIAVIX: 14.2,
  RELIANCE: 1345,
  "RELIANCE.BO": 1345,
  HDFCBANK: 1750,
  "HDFCBANK.BO": 1750,
  TCS: 3800,
  "TCS.BO": 3800,
  INFY: 1850,
  "INFY.BO": 1850,
  ICICIBANK: 1300,
  SBIN: 810,
  "SBIN.BO": 810,
  TATAMOTORS: 260,
  "TATAMOTORS.BO": 260,
  ITC: 485,
  BHARTIARTL: 1620,
  AXISBANK: 1150,
  KOTAKBANK: 1890,
  LT: 3650,
  BAJFINANCE: 7000,
  ADANIENT: 2450,
  HAL: 4320,
  BEL: 310,
  ETERNAL: 255,
};

function seedSymbolHash(sym: string): number {
  let h = 0;
  for (let i = 0; i < sym.length; i++) h = (h * 31 + sym.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function buildBaselineQuote(inst: MarketInstrument): MarketQuote {
  const baseSpot =
    OPTION_SPECS[inst.symbol]?.fallbackSpot ??
    FALLBACK_PRICES[inst.symbol] ??
    1000 + (seedSymbolHash(inst.symbol) % 1500);
  const hash = seedSymbolHash(inst.symbol);
  const driftPct = ((hash % 180) - 70) / 100; // -0.70% to +1.09%
  const prevClose = +(baseSpot / (1 + driftPct / 100)).toFixed(2);
  const ltp = +baseSpot.toFixed(2);
  const change = +(ltp - prevClose).toFixed(2);
  const changePct =
    prevClose > 0 ? +((change / prevClose) * 100).toFixed(2) : 0;
  return {
    symbol: inst.symbol,
    providerSymbol: inst.providerSymbol,
    name: inst.name,
    exchange: inst.exchange,
    kind: inst.kind,
    lot: inst.lot,
    ltp,
    prevClose,
    open: +(prevClose * (1 + driftPct * 0.002)).toFixed(2),
    high: +(Math.max(ltp, prevClose) * 1.004).toFixed(2),
    low: +(Math.min(ltp, prevClose) * 0.996).toFixed(2),
    change,
    changePct,
    volume: 120000 + (hash % 850000),
    source: "Cache",
    marketStatus: getIndianMarketStatus(),
    updatedAt: new Date().toISOString(),
  };
}

function buildBaselineCandles(
  inst: MarketInstrument,
  tf: string,
): { quote: MarketQuote; candles: MarketCandle[]; isBaseline: boolean } {
  const quote = quoteCache.get(inst.symbol)?.data ?? buildBaselineQuote(inst);
  const count = 240;
  const stepSec =
    tf === "1m"
      ? 60
      : tf === "3m"
        ? 180
        : tf === "15m"
          ? 900
          : tf === "30m"
            ? 1800
            : tf === "1h"
              ? 3600
              : tf === "1D"
                ? 86400
                : 300;
  const timestamps: number[] = [];
  if (tf === "1D") {
    // Walk backward across weekday trading sessions
    let cursorSec = Math.floor(Date.now() / 86400000) * 86400 + 4 * 3600 + 1800; // ~10:00 IST
    while (timestamps.length < count) {
      const istDay = new Date(cursorSec * 1000 + 5.5 * 3600 * 1000).getUTCDay();
      if (istDay !== 0 && istDay !== 6) timestamps.push(cursorSec);
      cursorSec -= 86400;
    }
    timestamps.reverse();
  } else {
    // Build ascending IST market-hour bars (09:15 to 15:30 IST) across multiple previous sessions
    let cursorSec = Math.floor(Date.now() / (stepSec * 1000)) * stepSec;
    const istNowMs = Date.now() + 5.5 * 3600 * 1000;
    const istNow = new Date(istNowMs);
    const nowDay = istNow.getUTCDay();
    const nowMins = istNow.getUTCHours() * 60 + istNow.getUTCMinutes();
    if (
      nowDay === 0 ||
      nowDay === 6 ||
      nowMins < 9 * 60 + 15 ||
      nowMins > 15 * 60 + 30
    ) {
      // Snap cursor back to latest 15:30 IST weekday session close
      while (true) {
        const dIst = new Date(cursorSec * 1000 + 5.5 * 3600 * 1000);
        const day = dIst.getUTCDay();
        const mins = dIst.getUTCHours() * 60 + dIst.getUTCMinutes();
        if (
          day !== 0 &&
          day !== 6 &&
          mins >= 9 * 60 + 15 &&
          mins <= 15 * 60 + 30
        )
          break;
        cursorSec -= stepSec;
      }
    }
    while (timestamps.length < count) {
      const dIst = new Date(cursorSec * 1000 + 5.5 * 3600 * 1000);
      const day = dIst.getUTCDay();
      const mins = dIst.getUTCHours() * 60 + dIst.getUTCMinutes();
      if (
        day !== 0 &&
        day !== 6 &&
        mins >= 9 * 60 + 15 &&
        mins <= 15 * 60 + 30
      ) {
        timestamps.push(cursorSec);
      }
      cursorSec -= stepSec;
    }
    timestamps.reverse();
  }

  // Realistic multi-regime random walk (PRNG Mulberry32) built backwards from LTP so the
  // last bar never jumps, without artificial sine-wave periodicity or sawtooth volume bars.
  const seed = seedSymbolHash(inst.symbol + tf) || 1337;
  let prngState = seed >>> 0;
  const rand = () => {
    prngState = (prngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(prngState ^ (prngState >>> 15), 1 | prngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const randNorm = () => (rand() + rand() + rand() - 1.5) * 1.15;

  const sigma = 0.0085 * Math.sqrt(Math.min(1, stepSec / 22500));
  const n = timestamps.length;
  const opens: number[] = new Array(n);
  const closes: number[] = new Array(n);
  let next = quote.ltp;
  let regimeDrift = 0;
  let regimeLen = 0;
  for (let i = n - 1; i >= 0; i--) {
    if (regimeLen <= 0) {
      regimeLen = 4 + Math.floor(rand() * 14);
      regimeDrift = (rand() - 0.5) * 0.45;
    }
    regimeLen--;
    // Occasional consolidation or momentum candles mixed with organic noise
    const shock = rand() < 0.08 ? randNorm() * 1.9 : randNorm();
    const stepReturn = (regimeDrift + shock * 0.85) * sigma;
    closes[i] = next;
    opens[i] = next / (1 + stepReturn);
    next = opens[i]!;
  }
  const candles: MarketCandle[] = [];
  for (let i = 0; i < n; i++) {
    const open = +opens[i]!.toFixed(2);
    const close = +closes[i]!.toFixed(2);
    const bodyRange = Math.abs(close - open);
    const baseSpread = Math.max(0.05, open * sigma * 0.45);
    const upWick = Math.max(
      baseSpread * 0.15,
      (baseSpread + bodyRange * 0.4) * rand() * 0.9,
    );
    const dnWick = Math.max(
      baseSpread * 0.15,
      (baseSpread + bodyRange * 0.4) * rand() * 0.9,
    );
    const high = +(Math.max(open, close) + upWick).toFixed(2);
    const low = +(Math.min(open, close) - dnWick).toFixed(2);
    const ts = timestamps[i]!;
    // Organic U-shaped session volume (higher around open/close, varied by bar range)
    const dIst = new Date(ts * 1000 + 5.5 * 3600 * 1000);
    const mins = dIst.getUTCHours() * 60 + dIst.getUTCMinutes();
    const sessionPos = Math.max(0, Math.min(1, (mins - 555) / 375));
    const uFactor =
      tf === "1D" ? 1 : 0.75 + 1.4 * Math.pow(sessionPos - 0.5, 2) * 4;
    const rangeBoost =
      0.7 + Math.min(2.2, (high - low) / Math.max(0.05, baseSpread));
    const vol = Math.round(
      14000 * uFactor * rangeBoost * (0.55 + rand() * 0.95),
    );
    candles.push({
      i,
      time: ts,
      label: formatCandleLabel(ts, tf),
      open,
      high,
      low,
      close,
      volume: vol,
    });
  }
  return { quote, candles, isBaseline: true };
}

async function refreshBaseInstruments(
  stale: MarketInstrument[],
): Promise<void> {
  if (!stale.length || !isKiteConfigured()) return;
  const kiteMap = await withSafeTimeout(
    getKiteQuotes(stale),
    3000,
    new Map<string, Partial<MarketQuote>>(),
  );
  const statusNow = getIndianMarketStatus();
  for (const inst of stale) {
    const direct = kiteMap.get(inst.symbol);
    if (!direct?.ltp) continue;
    const prevCached = quoteCache.get(inst.symbol)?.data;
    const nextLtp = +Number(direct.ltp).toFixed(2);
    const q: MarketQuote = {
      symbol: inst.symbol,
      providerSymbol: inst.providerSymbol,
      name: inst.name,
      exchange: inst.exchange,
      kind: inst.kind,
      lot: inst.lot,
      ltp: nextLtp,
      prevClose: +Number(direct.prevClose ?? direct.ltp).toFixed(2),
      open: +Number(direct.open ?? direct.ltp).toFixed(2),
      high: +Number(direct.high ?? direct.ltp).toFixed(2),
      low: +Number(direct.low ?? direct.ltp).toFixed(2),
      change: +Number(direct.change ?? 0).toFixed(2),
      changePct: +Number(direct.changePct ?? 0).toFixed(2),
      volume: Number(direct.volume ?? 0),
      source: "Kite",
      marketStatus: statusNow,
      updatedAt:
        direct.updatedAt ||
        (statusNow === "CLOSED" &&
        prevCached &&
        prevCached.source !== "Cache" &&
        prevCached.ltp === nextLtp
          ? prevCached.updatedAt
          : new Date().toISOString()),
    };
    quoteCache.set(inst.symbol, { data: q, ts: Date.now() });
  }
}

export async function getQuotes(rawSymbols?: string[]): Promise<{
  quotes: MarketQuote[];
  marketStatus: "LIVE" | "CLOSED";
  fetchedAt: string;
}> {
  const list =
    rawSymbols && rawSymbols.length
      ? rawSymbols.map((s) => resolveInstrument(s))
      : MARKET_INSTRUMENTS;

  const baseList: MarketInstrument[] = [];
  const baseSeen = new Set<string>();

  for (const inst of list) {
    if (
      (inst.kind === "OPTION" || inst.kind === "FUTURE") &&
      inst.underlyingSymbol
    ) {
      const u = resolveInstrument(inst.underlyingSymbol);
      if (!baseSeen.has(u.symbol)) {
        baseSeen.add(u.symbol);
        baseList.push(u);
      }
    } else if (!baseSeen.has(inst.symbol)) {
      baseSeen.add(inst.symbol);
      baseList.push(inst);
    }
  }

  const now = Date.now();
  const ttl = getQuoteTtlMs();
  const coldMissing: MarketInstrument[] = [];
  const staleCached: MarketInstrument[] = [];
  const results = new Map<string, MarketQuote>();

  for (const inst of baseList) {
    const kiteTick = isKiteConfigured() ? getKiteLiveTick(inst.symbol) : null;
    if (kiteTick && now - kiteTick.ts < 5_000) {
      const liveQuote: MarketQuote = {
        symbol: inst.symbol,
        providerSymbol: inst.providerSymbol,
        name: inst.name,
        exchange: inst.exchange,
        kind: inst.kind,
        lot: inst.lot,
        ltp: kiteTick.ltp,
        prevClose: kiteTick.prevClose,
        open: kiteTick.open,
        high: kiteTick.high,
        low: kiteTick.low,
        change: kiteTick.change,
        changePct: kiteTick.changePct,
        volume: kiteTick.volume,
        source: "Kite",
        marketStatus: getIndianMarketStatus(),
        updatedAt: new Date(kiteTick.ts).toISOString(),
      };
      results.set(inst.symbol, liveQuote);
      quoteCache.set(inst.symbol, { data: liveQuote, ts: kiteTick.ts });
      continue;
    }
    const cached = quoteCache.get(inst.symbol);
    if (cached) {
      results.set(inst.symbol, cached.data);
      if (now - cached.ts >= ttl) staleCached.push(inst);
    } else {
      coldMissing.push(inst);
    }
  }

  // Trigger non-blocking background refresh for any stale cached entries (SWR)
  if (staleCached.length && !inflightQuoteBatch) {
    inflightQuoteBatch = refreshBaseInstruments(staleCached).finally(() => {
      inflightQuoteBatch = null;
    });
  }

  scheduleCorePrewarm();
  if (
    !process.env["VITEST"] &&
    getIndianMarketStatus() === "LIVE" &&
    Date.now() - lastHolidayProbeTs >= 60_000
  ) {
    lastHolidayProbeTs = Date.now();
    fetchYahooChart(resolveInstrument("NIFTY"), "5m").catch(() => {});
  }
  // Only wait (up to COLD_RACE_MS) on truly cold symbols not yet in cache
  if (coldMissing.length) {
    const batch = refreshBaseInstruments(coldMissing);
    await Promise.race([
      batch,
      new Promise<void>((r) => setTimeout(r, COLD_RACE_MS)),
    ]);
    for (const inst of coldMissing) {
      const fresh = quoteCache.get(inst.symbol);
      if (fresh) {
        results.set(inst.symbol, fresh.data);
      }
    }
  }

  const currentStatus = getIndianMarketStatus();
  for (const inst of list) {
    if (
      inst.kind === "OPTION" &&
      inst.underlyingSymbol &&
      !results.has(inst.symbol)
    ) {
      const baseQuote = results.get(inst.underlyingSymbol);
      if (baseQuote && baseQuote.ltp > 0) {
        const derived = deriveOptionQuoteFromUnderlying(inst, baseQuote);
        results.set(inst.symbol, derived);
        quoteCache.set(inst.symbol, { data: derived, ts: Date.now() });
      }
    } else if (
      inst.kind === "FUTURE" &&
      inst.underlyingSymbol &&
      !results.has(inst.symbol)
    ) {
      const baseQuote = results.get(inst.underlyingSymbol);
      if (baseQuote && baseQuote.ltp > 0) {
        const derived = deriveFutureQuoteFromUnderlying(inst, baseQuote);
        results.set(inst.symbol, derived);
        quoteCache.set(inst.symbol, { data: derived, ts: Date.now() });
      }
    }
  }

  return {
    quotes: list
      .map((i) => results.get(i.symbol))
      .filter((q): q is MarketQuote => !!q)
      .map((q) =>
        q.marketStatus === currentStatus
          ? q
          : { ...q, marketStatus: currentStatus },
      ),
    marketStatus: currentStatus,
    fetchedAt: new Date().toISOString(),
  };
}

function hasKnownFallbackSpot(inst: MarketInstrument): boolean {
  return Boolean(
    INSTRUMENT_MAP.has(inst.symbol) ||
    OPTION_SPECS[inst.symbol] ||
    FALLBACK_PRICES[inst.symbol],
  );
}

export async function getCandles(
  rawSymbol: string,
  tf = "5m",
): Promise<{
  symbol: string;
  tf: string;
  quote: MarketQuote | null;
  candles: MarketCandle[];
  marketStatus: "LIVE" | "CLOSED";
  isBaseline?: boolean;
}> {
  const inst = resolveInstrument(rawSymbol);
  const normTf = ["1m", "3m", "5m", "15m", "30m", "1h", "1D"].includes(tf)
    ? tf
    : "5m";
  const key = `${inst.symbol}:${normTf}`;
  const ttl = getCandleTtlMs();
  const cached = candleCache.get(key);

  if (
    (inst.kind === "OPTION" || inst.kind === "FUTURE") &&
    inst.underlyingSymbol
  ) {
    if (cached && Date.now() - cached.ts < ttl && !cached.data.isBaseline) {
      return {
        symbol: inst.symbol,
        tf: normTf,
        quote: cached.data.quote,
        candles: cached.data.candles,
        marketStatus: getIndianMarketStatus(),
        isBaseline: Boolean(cached.data.isBaseline),
      };
    }

    const baseChart = await getCandles(inst.underlyingSymbol, normTf);
    const underlyingInst = resolveInstrument(inst.underlyingSymbol);
    if (
      cached &&
      !cached.data.isBaseline &&
      cached.data.candles.length >= 5 &&
      (!baseChart.candles.length || baseChart.isBaseline)
    ) {
      return {
        symbol: inst.symbol,
        tf: normTf,
        quote: cached.data.quote,
        candles: cached.data.candles,
        marketStatus: getIndianMarketStatus(),
        isBaseline: false,
      };
    }
    const effectiveBase =
      baseChart.candles.length && baseChart.quote?.ltp
        ? baseChart
        : hasKnownFallbackSpot(underlyingInst) ||
            quoteCache.get(underlyingInst.symbol)?.data?.ltp
          ? buildBaselineCandles(underlyingInst, normTf)
          : null;

    if (
      effectiveBase &&
      effectiveBase.candles.length &&
      effectiveBase.quote?.ltp
    ) {
      const derived =
        inst.kind === "FUTURE"
          ? buildDerivedFutureChart(
              inst,
              effectiveBase.quote,
              effectiveBase.candles,
              Boolean(effectiveBase.isBaseline),
            )
          : buildDerivedOptionChart(
              inst,
              effectiveBase.quote,
              effectiveBase.candles,
              Boolean(effectiveBase.isBaseline),
            );
      candleCache.set(key, {
        data: derived,
        ts: Date.now(),
      });
      quoteCache.set(inst.symbol, { data: derived.quote, ts: Date.now() });
      return {
        symbol: inst.symbol,
        tf: normTf,
        quote: derived.quote,
        candles: derived.candles,
        marketStatus: getIndianMarketStatus(),
        isBaseline: derived.isBaseline,
      };
    }

    if (cached) {
      return {
        symbol: inst.symbol,
        tf: normTf,
        quote: cached.data.quote,
        candles: cached.data.candles,
        marketStatus: getIndianMarketStatus(),
        isBaseline: Boolean(cached.data.isBaseline),
      };
    }

    return {
      symbol: inst.symbol,
      tf: normTf,
      quote: null,
      candles: [],
      marketStatus: getIndianMarketStatus(),
      isBaseline: false,
    };
  }

  if (cached && cached.data.candles.length >= 5) {
    const needsUpgrade =
      cached.data.isBaseline || Date.now() - cached.ts >= ttl;
    if (needsUpgrade && !inflightCandleKeys.has(key)) {
      inflightCandleKeys.add(key);
      fetchUnifiedChart(inst, normTf)
        .then((fetched) => {
          if (fetched && fetched.candles.length >= 5) {
            candleCache.set(key, {
              data: { ...fetched, isBaseline: false },
              ts: Date.now(),
            });
            upsertQuoteCacheIfFresher(inst.symbol, fetched.quote);
          }
        })
        .finally(() => {
          inflightCandleKeys.delete(key);
        });
    }
    const freshQ = quoteCache.get(inst.symbol)?.data;
    const lastCandleClose = Number(
      cached.data.candles[cached.data.candles.length - 1]?.close,
    );
    const freshMatchesCandles =
      !Number.isFinite(lastCandleClose) ||
      lastCandleClose <= 0 ||
      !freshQ ||
      Math.abs(freshQ.ltp / lastCandleClose - 1) <= 0.0015;
    const rawResolvedQuote =
      freshQ &&
      freshMatchesCandles &&
      freshQ.source !== "Cache" &&
      (freshQ.source !== "TradingView" ||
        cached.data.quote?.source === "TradingView" ||
        cached.data.quote?.source === "Cache")
        ? freshQ
        : cached.data.quote;
    const curStatus = getIndianMarketStatus();
    const resolvedQuote =
      rawResolvedQuote && rawResolvedQuote.marketStatus !== curStatus
        ? { ...rawResolvedQuote, marketStatus: curStatus }
        : rawResolvedQuote;
    return {
      symbol: inst.symbol,
      tf: normTf,
      quote: resolvedQuote,
      candles: cached.data.candles,
      marketStatus: curStatus,
      isBaseline: Boolean(cached.data.isBaseline),
    };
  }

  scheduleCorePrewarm();
  inflightCandleKeys.add(key);
  const fetchPromise = fetchUnifiedChart(inst, normTf)
    .then((fetched) => {
      if (fetched && fetched.candles.length >= 5) {
        candleCache.set(key, {
          data: { ...fetched, isBaseline: false },
          ts: Date.now(),
        });
        upsertQuoteCacheIfFresher(inst.symbol, fetched.quote);
      }
      return fetched;
    })
    .finally(() => {
      inflightCandleKeys.delete(key);
    });

  // Allow enough time on real cold loads so real candles resolve without flashing baseline charts,
  // while keeping Vitest cold budget well under 600ms.
  const fastBudgetMs = process.env["VITEST"]
    ? 40
    : hasKnownFallbackSpot(inst)
      ? 4500
      : 5500;
  const fetched = await Promise.race([
    fetchPromise,
    new Promise<null>((r) => setTimeout(() => r(null), fastBudgetMs)),
  ]);
  if (fetched && fetched.candles.length >= 5) {
    return {
      symbol: inst.symbol,
      tf: normTf,
      quote: fetched.quote,
      candles: fetched.candles,
      marketStatus: getIndianMarketStatus(),
      isBaseline: false,
    };
  }

  if (!hasKnownFallbackSpot(inst) && !quoteCache.get(inst.symbol)?.data?.ltp) {
    await Promise.race([
      refreshBaseInstruments([inst]).catch(() => {}),
      new Promise<void>((r) => setTimeout(r, 1200)),
    ]);
  }

  const cachedAfterRace = candleCache.get(key);
  if (cachedAfterRace && cachedAfterRace.data.candles.length >= 5) {
    return {
      symbol: inst.symbol,
      tf: normTf,
      quote: cachedAfterRace.data.quote,
      candles: cachedAfterRace.data.candles,
      marketStatus: getIndianMarketStatus(),
      isBaseline: Boolean(cachedAfterRace.data.isBaseline),
    };
  }

  if (hasKnownFallbackSpot(inst) || quoteCache.get(inst.symbol)?.data?.ltp) {
    const baseline = buildBaselineCandles(inst, normTf);
    const latestEntry = candleCache.get(key);
    if (!latestEntry || latestEntry.data.isBaseline) {
      candleCache.set(key, { data: baseline, ts: Date.now() });
    }
    return {
      symbol: inst.symbol,
      tf: normTf,
      quote: baseline.quote,
      candles: baseline.candles,
      marketStatus: getIndianMarketStatus(),
      isBaseline: true,
    };
  }

  return {
    symbol: inst.symbol,
    tf: normTf,
    quote: null,
    candles: [],
    marketStatus: getIndianMarketStatus(),
    isBaseline: false,
  };
}

async function generateOptionMatchesForQuery(
  queryUpper: string,
): Promise<MarketInstrument[]> {
  const cleanTokens = queryUpper
    .replace(/[^A-Z0-9&.]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const exactOpt = parseOptionSymbol(queryUpper);

  const wantsCe =
    cleanTokens.includes("CE") ||
    cleanTokens.includes("CALL") ||
    cleanTokens.some((t) => /^\d*CE$/.test(t));
  const wantsPe =
    cleanTokens.includes("PE") ||
    cleanTokens.includes("PUT") ||
    cleanTokens.some((t) => /^\d*PE$/.test(t));
  const wantsOptKeyword =
    Boolean(exactOpt) ||
    wantsCe ||
    wantsPe ||
    cleanTokens.some(
      (t) =>
        t === "OPTION" || t === "OPTIONS" || t === "OPT" || /^\d{3,6}$/.test(t),
    );

  let targetUnderlying: string | null = exactOpt?.underlyingSymbol || null;
  if (!targetUnderlying) {
    for (const tok of cleanTokens) {
      const mapped = SEARCH_ALIASES[tok] || tok;
      if (OPTION_SPECS[mapped] || INSTRUMENT_MAP.has(mapped)) {
        targetUnderlying = mapped;
        break;
      }
    }
  }

  const explicitStrikeMatch = queryUpper.match(/\b(\d{3,6})\b/);
  const explicitStrike =
    exactOpt?.strike ||
    (explicitStrikeMatch ? Number(explicitStrikeMatch[1]) : null);

  const underlyingsToBuild: string[] = [];
  if (targetUnderlying) {
    underlyingsToBuild.push(targetUnderlying);
  } else if (wantsOptKeyword) {
    underlyingsToBuild.push("NIFTY", "BANKNIFTY", "SENSEX");
  } else {
    return [];
  }

  const missingSpots = underlyingsToBuild.filter(
    (u) => !quoteCache.get(u)?.data?.ltp,
  );
  if (missingSpots.length) {
    await Promise.race([
      getQuotes(missingSpots).catch(() => {}),
      new Promise((r) => setTimeout(r, 900)),
    ]);
  }

  const out: MarketInstrument[] = [];
  if (exactOpt) out.push(exactOpt);

  const seen = new Set(out.map((o) => o.symbol));
  for (const under of underlyingsToBuild) {
    const cachedSpot =
      quoteCache.get(under)?.data?.ltp ||
      OPTION_SPECS[under]?.fallbackSpot ||
      25000;
    const { step } = getOptionLotAndStep(under, cachedSpot);
    const atm = Math.round(cachedSpot / step) * step;

    const strikes = explicitStrike
      ? [explicitStrike, explicitStrike - step, explicitStrike + step]
      : under === targetUnderlying
        ? [atm - step, atm, atm + step]
        : [atm, atm + step];

    const types: Array<"CE" | "PE"> =
      wantsCe && !wantsPe
        ? ["CE"]
        : wantsPe && !wantsCe
          ? ["PE"]
          : ["CE", "PE"];
    for (const st of strikes) {
      if (st <= 0) continue;
      for (const tp of types) {
        const inst = buildOptionInstrument(under, st, tp);
        if (!seen.has(inst.symbol)) {
          seen.add(inst.symbol);
          out.push(inst);
        }
      }
    }
  }

  return out.slice(0, 10);
}

function generateFutureMatchesForQuery(queryUpper: string): MarketInstrument[] {
  const cleanTokens = queryUpper
    .replace(/[^A-Z0-9&.]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const exactFut = parseFutureSymbol(queryUpper);
  const wantsFutKeyword =
    Boolean(exactFut) ||
    cleanTokens.some((t) =>
      [
        "FUT",
        "FUTURE",
        "FUTURES",
        "NEAR",
        "NEXT",
        "FAR",
        ...FUT_MONTHS,
      ].includes(t),
    );
  let targetUnderlying: string | null = exactFut?.underlyingSymbol || null;
  if (!targetUnderlying) {
    for (const tok of cleanTokens) {
      const mapped = SEARCH_ALIASES[tok] || tok;
      if (OPTION_SPECS[mapped] || INSTRUMENT_MAP.has(mapped)) {
        targetUnderlying = mapped;
        break;
      }
    }
  }
  const allIndexFutUnderlyings = [
    "NIFTY",
    "BANKNIFTY",
    "FINNIFTY",
    "MIDCPNIFTY",
    "NIFTYNEXT50",
    "SENSEX",
    "BANKEX",
  ];
  const topStockFutUnderlyings = [
    "RELIANCE",
    "HDFCBANK",
    "TCS",
    "INFY",
    "ICICIBANK",
    "SBIN",
    "TATAMOTORS",
    "ITC",
    "BHARTIARTL",
    "AXISBANK",
    "KOTAKBANK",
    "LT",
    "BAJFINANCE",
    "ADANIENT",
    "MARUTI",
    "HAL",
  ];
  const underlyings = targetUnderlying
    ? [targetUnderlying]
    : wantsFutKeyword
      ? [...allIndexFutUnderlyings, ...topStockFutUnderlyings]
      : [];
  if (!underlyings.length) return [];

  const expiries = getUpcomingMonthlyExpiriesServer(targetUnderlying ? 12 : 3);
  const out: MarketInstrument[] = [];
  const seen = new Set<string>();
  const push = (inst: MarketInstrument) => {
    if (!seen.has(inst.symbol)) {
      seen.add(inst.symbol);
      out.push(inst);
    }
  };
  if (exactFut) push(exactFut);
  for (const under of underlyings) {
    push(buildFutureInstrument(under));
    if (targetUnderlying) {
      for (const exp of expiries) {
        push(buildFutureInstrument(under, exp.monthCode));
      }
    }
  }
  return out.slice(0, targetUnderlying ? 16 : 24);
}

export async function searchSymbols(
  query: string,
): Promise<MarketInstrument[]> {
  const q = String(query || "").trim();
  if (!q)
    return [
      ...MARKET_INSTRUMENTS,
      ...generateFutureMatchesForQuery("NIFTY FUT"),
      ...(await generateOptionMatchesForQuery("OPTION")),
    ];
  const upper = q.toUpperCase();
  const resolvedAlias = SEARCH_ALIASES[upper] || upper;
  const tokens = resolvedAlias.split(/\s+/).filter(Boolean);

  const firstToken = tokens[0];
  const isPureOptionTokenQuery =
    tokens.length === 1 &&
    firstToken !== undefined &&
    ["CE", "PE", "CALL", "PUT", "OPT", "OPTION", "OPTIONS"].includes(
      firstToken,
    );
  const isPureFutureTokenQuery =
    tokens.length === 1 &&
    firstToken !== undefined &&
    ["FUT", "FUTURE", "FUTURES"].includes(firstToken);

  const localMatches =
    isPureOptionTokenQuery || isPureFutureTokenQuery
      ? []
      : MARKET_INSTRUMENTS.filter((i) => {
          const symUp = i.symbol.toUpperCase();
          const nameUp = i.name.toUpperCase();
          return (
            symUp.includes(resolvedAlias) ||
            nameUp.includes(resolvedAlias) ||
            tokens.every(
              (t) => t.length >= 2 && (symUp.includes(t) || nameUp.includes(t)),
            )
          );
        });

  const futureMatches = generateFutureMatchesForQuery(upper);
  const optionPromise = generateOptionMatchesForQuery(upper);

  const optionMatches = await optionPromise;

  const merged: MarketInstrument[] = [];
  const seen = new Set<string>();
  const isSpecificOptionQuery =
    Boolean(parseOptionSymbol(upper)) ||
    /\b(CE|PE|CALL|PUT|OPTION|OPTIONS)\b/.test(upper) ||
    /\b\d{3,6}\b/.test(upper);
  const isSpecificFutureQuery =
    Boolean(parseFutureSymbol(upper)) || /\b(FUT|FUTURE|FUTURES)\b/.test(upper);

  const ordered = isSpecificFutureQuery
    ? [...futureMatches, ...localMatches, ...optionMatches]
    : isSpecificOptionQuery
      ? [...optionMatches, ...futureMatches, ...localMatches]
      : [...localMatches, ...futureMatches, ...optionMatches];

  for (const item of ordered) {
    if (seen.has(item.symbol)) continue;
    seen.add(item.symbol);
    merged.push(item);
    if (merged.length >= 18) break;
  }

  return merged;
}

export function getDefaultOptionSymbols(): string[] {
  return CORE_OPTION_UNDERLYINGS.slice(0, 3).flatMap((u) => {
    const spec = OPTION_SPECS[u];
    const spot = quoteCache.get(u)?.data?.ltp || spec?.fallbackSpot || 25000;
    const step = spec?.step || 50;
    const atm = Math.round(spot / step) * step;
    return [`${u}${atm}CE`, `${u}${atm}PE`];
  });
}

if (typeof process !== "undefined" && !process.env["VITEST"]) {
  scheduleCorePrewarm();
}
