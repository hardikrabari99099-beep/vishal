// Server-only: Gemini & OpenAI powered A-to-Z Site Editor for IndiFunded Admin.
import { Type, type Schema } from "@google/genai";
import {
  GeminiClientError,
  callGeminiGenerateContent,
  readGeminiApiKey,
} from "./gemini-client";
import {
  OpenAiClientError,
  callOpenAiChat,
  readOpenAiApiKey,
} from "./openai-client";
import { utrLast4 } from "../lib/trust";

export class AiEditorError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type CollectionAction = {
  action: "create" | "update" | "delete";
  id?: string;
  data: Record<string, unknown>;
};

export type PayoutProofRecord = {
  payout_id: string;
  trader_name: string;
  trader_id: string;
  account_id: string;
  account_size: string;
  plan: string;
  city: string;
  amount: number;
  method: string;
  utr_last4: string;
  request_date: string;
  payment_date: string;
  processing_hours: number;
  enabled: boolean;
  sample: false;
};

export type AiSiteEditPlan = {
  reply: string;
  summary_bullets: string[];
  settings_patch: Record<string, unknown>;
  plan_actions: CollectionAction[];
  blog_actions: CollectionAction[];
  coupon_actions: CollectionAction[];
  payout_proof_actions: CollectionAction[];
};

export const MAX_PAYOUT_PROOFS = 250;

export function parseIndianAmount(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw * 100) / 100);
  }
  const s = String(raw ?? "")
    .trim()
    .replace(/[₹,\s]/g, "")
    .toUpperCase();
  if (!s) return 0;
  const croreMatch = s.match(/^(-?\d+(?:\.\d+)?)CR(?:ORES?)?$/);
  if (croreMatch) return Math.max(0, Math.round(Number(croreMatch[1]) * 1e7));
  const lakhMatch = s.match(/^(-?\d+(?:\.\d+)?)L(?:AKHS?)?$/);
  if (lakhMatch) return Math.max(0, Math.round(Number(lakhMatch[1]) * 1e5));
  const kMatch = s.match(/^(-?\d+(?:\.\d+)?)K$/);
  if (kMatch) return Math.max(0, Math.round(Number(kMatch[1]) * 1e3));
  const numeric = Number(s.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(numeric) || numeric < 0) return 0;
  return Math.round(numeric * 100) / 100;
}

export function normalizePayoutRail(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const up = s.toUpperCase();
  if (!up) return "IMPS";
  if (
    up.includes("UPI") ||
    up.includes("GPAY") ||
    up.includes("PHONEPE") ||
    up.includes("PAYTM")
  ) {
    return "UPI";
  }
  if (up.includes("RTGS")) return "NEFT";
  if (up.includes("NEFT")) return "NEFT";
  if (up.includes("IMPS")) return "IMPS";
  if (up.includes("BANK")) return "Bank transfer";
  return s.slice(0, 32);
}

export function normalizeAccountTier(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const up = s.toUpperCase().replace(/\s+/g, "");
  if (!up) return "₹5L";
  if (/10L|10LAKH|1000000|10,00,000|1M/.test(up)) return "₹10L";
  if (/5L|5LAKH|500000|5,00,000/.test(up)) return "₹5L";
  if (/2\.?5L|250000|2,50,000/.test(up)) return "₹2.5L";
  if (/1L|1LAKH|100000|1,00,000/.test(up)) return "₹1L";
  return s.slice(0, 24);
}

function cleanText(raw: unknown, maxLen: number): string {
  return String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function parseProcessingHours(
  raw: unknown,
  reqDate: string,
  payDate: string,
): number {
  const direct = Number(String(raw ?? "").replace(/[^0-9.]/g, ""));
  if (Number.isFinite(direct) && direct > 0 && direct <= 168) {
    return Math.round(direct * 10) / 10;
  }
  if (reqDate && payDate) {
    const a = Date.parse(reqDate);
    const b = Date.parse(payDate);
    if (Number.isFinite(a) && Number.isFinite(b) && b > a) {
      const hrs = (b - a) / 3600000;
      if (hrs > 0.1 && hrs <= 168) return Math.round(hrs * 10) / 10;
    }
  }
  return 4.2;
}

export function sanitizePayoutProof(
  raw: Record<string, unknown>,
  fallbackId?: string,
): PayoutProofRecord {
  const rawId = cleanText(
    raw["payout_id"] ?? raw["payoutId"] ?? raw["id"] ?? fallbackId ?? "",
    48,
  );
  const payout_id =
    rawId || `IF-PAY-${Date.now().toString(36).toUpperCase().slice(-5)}`;
  const trader_name = cleanText(
    raw["trader_name"] ??
      raw["traderName"] ??
      raw["name"] ??
      raw["trader"] ??
      "",
    80,
  );
  const trader_id = cleanText(raw["trader_id"] ?? raw["traderId"] ?? "", 40);
  const account_id = cleanText(raw["account_id"] ?? raw["accountId"] ?? "", 40);
  const plan = cleanText(raw["plan"] ?? raw["program"] ?? "Funded Account", 60);
  const account_size = normalizeAccountTier(
    raw["account_size"] ??
      raw["accountSize"] ??
      raw["tier"] ??
      account_id ??
      plan,
  );
  const city = cleanText(raw["city"] ?? raw["location"] ?? "", 60);
  const amount = parseIndianAmount(
    raw["amount"] ?? raw["payout_amount"] ?? raw["payout"],
  );
  const method = normalizePayoutRail(
    raw["method"] ?? raw["rail"] ?? raw["payment_method"],
  );
  // Privacy guard: ALWAYS store at most the last 4 alphanumeric characters of any UTR.
  const utr_last4 = utrLast4(
    raw["utr_last4"] ?? raw["utrLast4"] ?? raw["utr"] ?? raw["utr_ref"] ?? "",
  );
  const request_date = cleanText(
    raw["request_date"] ?? raw["requestDate"] ?? "",
    32,
  );
  const payment_date = cleanText(
    raw["payment_date"] ??
      raw["paymentDate"] ??
      raw["date"] ??
      raw["settled"] ??
      "",
    32,
  );
  const processing_hours = parseProcessingHours(
    raw["processing_hours"] ?? raw["processingHours"] ?? raw["hours"],
    request_date,
    payment_date,
  );

  return {
    payout_id,
    trader_name,
    trader_id,
    account_id,
    account_size,
    plan,
    city,
    amount,
    method,
    utr_last4,
    request_date,
    payment_date,
    processing_hours,
    enabled: raw["enabled"] !== false,
    sample: false,
  };
}

export function sanitizePayoutProofArray(
  arr: unknown[],
  startIndex = 0,
): PayoutProofRecord[] {
  const seen = new Set<string>();
  const out: PayoutProofRecord[] = [];
  for (let i = 0; i < arr.length && out.length < MAX_PAYOUT_PROOFS; i++) {
    const item = arr[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    let fallbackId = `IF-PAY-${String(3001 + startIndex + i)}`;
    while (seen.has(fallbackId.toLowerCase())) {
      fallbackId = `IF-PAY-${String(3001 + startIndex + i + seen.size)}`;
    }
    const clean = sanitizePayoutProof(
      item as Record<string, unknown>,
      fallbackId,
    );
    const key = clean.payout_id.toLowerCase();
    if (seen.has(key)) {
      // Overwrite existing duplicate with latest sanitized entry
      const existingIdx = out.findIndex(
        (p) => p.payout_id.toLowerCase() === key,
      );
      if (existingIdx >= 0) out[existingIdx] = clean;
    } else {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function applyPayoutProofActions(
  currentProofs: unknown,
  actions: CollectionAction[],
): { proofs: PayoutProofRecord[]; count: number } {
  const existing = Array.isArray(currentProofs)
    ? sanitizePayoutProofArray(currentProofs)
    : [];
  let list = [...existing];
  let count = 0;

  for (const act of actions || []) {
    if (!act || typeof act !== "object") continue;
    const d = act.data && typeof act.data === "object" ? act.data : {};
    const targetId = cleanText(
      act.id ?? d["payout_id"] ?? "",
      48,
    ).toLowerCase();

    if (act.action === "delete" && targetId) {
      const beforeLen = list.length;
      list = list.filter((p) => p.payout_id.toLowerCase() !== targetId);
      if (list.length < beforeLen) count++;
    } else if (act.action === "update" && targetId) {
      const idx = list.findIndex((p) => p.payout_id.toLowerCase() === targetId);
      if (idx >= 0) {
        const merged: Record<string, unknown> = {
          ...list[idx],
          ...d,
          payout_id: list[idx].payout_id,
        };
        if (
          "utr_last4" in d ||
          "utrLast4" in d ||
          "utr" in d ||
          "utr_ref" in d
        ) {
          merged["utr_last4"] = utrLast4(
            d["utr_last4"] ?? d["utrLast4"] ?? d["utr"] ?? d["utr_ref"],
          );
          delete merged["utr"];
          delete merged["utr_ref"];
        }
        list[idx] = sanitizePayoutProof(merged);
        count++;
      }
    } else if (act.action === "create") {
      if (list.length >= MAX_PAYOUT_PROOFS) continue;
      let seq = 3001 + list.length;
      while (list.some((p) => p.payout_id.toLowerCase() === `if-pay-${seq}`)) {
        seq++;
      }
      const created = sanitizePayoutProof(d, `IF-PAY-${seq}`);
      const dupIdx = list.findIndex(
        (p) => p.payout_id.toLowerCase() === created.payout_id.toLowerCase(),
      );
      if (dupIdx >= 0) {
        list[dupIdx] = created;
      } else {
        list.unshift(created);
      }
      count++;
    }
  }

  return { proofs: list.slice(0, MAX_PAYOUT_PROOFS), count };
}

const geminiActionItemSchema = (dataDescription: string): Schema => ({
  type: Type.OBJECT,
  required: ["action", "id", "data_json"],
  properties: {
    action: {
      type: Type.STRING,
      description: "One of: create, update, delete",
    },
    id: {
      type: Type.STRING,
      nullable: true,
      description: "Existing item id for update or delete, or null for create",
    },
    data_json: {
      type: Type.STRING,
      description: dataDescription,
    },
  },
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  required: [
    "reply",
    "summary_bullets",
    "settings_patch_json",
    "plan_actions",
    "blog_actions",
    "coupon_actions",
  ],
  properties: {
    reply: {
      type: Type.STRING,
      description:
        "Clear, concise message explaining every edit prepared for the admin (max 2-3 sentences).",
    },
    summary_bullets: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Exact bullet list of every change made across settings, plans, blogs, or coupons.",
    },
    settings_patch_json: {
      type: Type.STRING,
      description:
        "Strict JSON string representing a partial deep-merge patch for site_settings. Return '{}' if only plans/blogs/coupons are changing.",
    },
    plan_actions: {
      type: Type.ARRAY,
      description:
        "Optional create/update/delete operations on challenge plans. Return [] if none.",
      items: geminiActionItemSchema(
        "JSON string with plan fields (name, account_size, challenge_fee, original_price, profit_target_points, profit_share, max_loss_limit, min_trading_days, total_trading_days, trades_per_day, description, features[], popular, order).",
      ),
    },
    blog_actions: {
      type: Type.ARRAY,
      description:
        "Optional create/update/delete operations on blog posts. Return [] if none.",
      items: geminiActionItemSchema(
        "JSON string with blog fields (title, slug, excerpt, content, author, published).",
      ),
    },
    coupon_actions: {
      type: Type.ARRAY,
      description:
        "Optional create/update/delete operations on discount coupon codes. Return [] if none.",
      items: geminiActionItemSchema(
        "JSON string with coupon fields (code, discount_percent, active, description, max_uses).",
      ),
    },
    payout_proof_actions: {
      type: Type.ARRAY,
      description:
        "Optional create/update/delete operations on public 'Paid, and verifiable' payout proofs (trust.payout_proofs). Use this whenever the admin adds single or bulk real payout data! Return [] if none.",
      items: geminiActionItemSchema(
        "JSON string with payout proof fields: payout_id (optional unique ID like IF-PAY-3001), trader_name, trader_id (optional), account_id (optional), account_size (₹1L|₹2.5L|₹5L|₹10L), plan (e.g. 1-Step Funded|Instant Funding|Classic Funded), city, amount (number in INR), method (UPI|IMPS|NEFT|Bank transfer), utr_last4 (ONLY last 4 alphanumeric characters), request_date (optional), payment_date, processing_hours (optional number), enabled (true).",
      ),
    },
  },
};

const openAiActionItemSchema = (dataDescription: string) => ({
  type: "object",
  additionalProperties: false,
  required: ["action", "id", "data_json"],
  properties: {
    action: {
      type: "string",
      enum: ["create", "update", "delete"],
      description: "One of: create, update, delete",
    },
    id: {
      type: ["string", "null"],
      description: "Existing item id for update or delete, or null for create",
    },
    data_json: {
      type: "string",
      description: dataDescription,
    },
  },
});

const openAiResponseSchema: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: [
    "reply",
    "summary_bullets",
    "settings_patch_json",
    "plan_actions",
    "blog_actions",
    "coupon_actions",
  ],
  properties: {
    reply: {
      type: "string",
      description:
        "Clear, concise message explaining every edit prepared for the admin (max 2-3 sentences).",
    },
    summary_bullets: {
      type: "array",
      items: { type: "string" },
      description:
        "Exact bullet list of every change made across settings, plans, blogs, or coupons.",
    },
    settings_patch_json: {
      type: "string",
      description:
        "Strict JSON string representing a partial deep-merge patch for site_settings. Return '{}' if only plans/blogs/coupons are changing.",
    },
    plan_actions: {
      type: "array",
      description:
        "Optional create/update/delete operations on challenge plans. Return [] if none.",
      items: openAiActionItemSchema(
        "JSON string with plan fields (name, account_size, challenge_fee, original_price, profit_target_points, profit_share, max_loss_limit, min_trading_days, total_trading_days, trades_per_day, description, features[], popular, order).",
      ),
    },
    blog_actions: {
      type: "array",
      description:
        "Optional create/update/delete operations on blog posts. Return [] if none.",
      items: openAiActionItemSchema(
        "JSON string with blog fields (title, slug, excerpt, content, author, published).",
      ),
    },
    coupon_actions: {
      type: "array",
      description:
        "Optional create/update/delete operations on discount coupon codes. Return [] if none.",
      items: openAiActionItemSchema(
        "JSON string with coupon fields (code, discount_percent, active, description, max_uses).",
      ),
    },
    payout_proof_actions: {
      type: "array",
      description:
        "Optional create/update/delete operations on public 'Paid, and verifiable' payout proofs (trust.payout_proofs). Use this whenever the admin adds single or bulk real payout data! Return [] if none.",
      items: openAiActionItemSchema(
        "JSON string with payout proof fields: payout_id (optional unique ID like IF-PAY-3001), trader_name, trader_id (optional), account_id (optional), account_size (₹1L|₹2.5L|₹5L|₹10L), plan (e.g. 1-Step Funded|Instant Funding|Classic Funded), city, amount (number in INR), method (UPI|IMPS|NEFT|Bank transfer), utr_last4 (ONLY last 4 alphanumeric characters), request_date (optional), payment_date, processing_hours (optional number), enabled (true).",
      ),
    },
  },
};

function safeParseJsonObject(
  raw: unknown,
  fallback = {},
): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (!raw || typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/gm, "").trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Strips giant inline base64 data URLs from prompt context so AI calls stay
 * fast (~1-3s) and never exhaust token-per-minute limits.
 */
export function compactSettingsForPrompt(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[truncated]";
  if (typeof value === "string") {
    if (value.startsWith("data:") && value.length > 256) {
      const mime = value.slice(5, value.indexOf(";")) || "media";
      const kb = Math.max(1, Math.round(value.length / 1024));
      return `[inline ${mime} omitted (${kb}KB)]`;
    }
    if (value.length > 1200) {
      return `${value.slice(0, 1180)}…`;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => compactSettingsForPrompt(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "email_config" || k === "smtp_password") continue;
      out[k] = compactSettingsForPrompt(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function deepMergeObjects(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (
      base &&
      typeof base[k] === "object" &&
      base[k] !== null &&
      !Array.isArray(base[k]) &&
      v &&
      typeof v === "object" &&
      !Array.isArray(v)
    ) {
      out[k] = deepMergeObjects(
        base[k] as Record<string, unknown>,
        v as Record<string, unknown>,
      );
    } else {
      out[k] = v;
    }
  }
  return out;
}

export type DiffEntry = {
  path: string;
  before: string;
  after: string;
};

function summarizeVal(v: unknown): string {
  if (v === undefined) return "(unset)";
  if (v === null) return "null";
  if (typeof v === "string") return v.length > 120 ? `${v.slice(0, 117)}…` : v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.length} items]`;
  return JSON.stringify(v).slice(0, 120);
}

export function collectSettingsDiffs(
  before: Record<string, unknown>,
  patch: Record<string, unknown>,
  prefix = "",
): DiffEntry[] {
  const diffs: DiffEntry[] = [];
  for (const [k, v] of Object.entries(patch || {})) {
    const path = prefix ? `${prefix}.${k}` : k;
    const prevVal = before ? before[k] : undefined;
    if (
      v &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      prevVal &&
      typeof prevVal === "object" &&
      !Array.isArray(prevVal)
    ) {
      diffs.push(
        ...collectSettingsDiffs(
          prevVal as Record<string, unknown>,
          v as Record<string, unknown>,
          path,
        ),
      );
    } else if (JSON.stringify(prevVal) !== JSON.stringify(v)) {
      diffs.push({
        path,
        before: summarizeVal(prevVal),
        after: summarizeVal(v),
      });
    }
  }
  return diffs;
}

export async function generateAiSiteEdit(input: {
  prompt: string;
  history?: Array<{ role: "user" | "assistant"; text: string }>;
  currentSettings: Record<string, unknown>;
  plans: Array<Record<string, unknown>>;
  blogs: Array<Record<string, unknown>>;
  coupons: Array<Record<string, unknown>>;
}): Promise<AiSiteEditPlan> {
  const userPrompt = String(input.prompt || "").trim();
  if (!userPrompt) {
    throw new AiEditorError(
      400,
      "Please describe what you want to change on the site.",
    );
  }
  if (userPrompt.length > 40000) {
    throw new AiEditorError(400, "Prompt is too long (max 40,000 characters).");
  }

  const geminiKey = readGeminiApiKey();
  const openAiKey = readOpenAiApiKey();
  if (!geminiKey && !openAiKey) {
    throw new AiEditorError(
      503,
      "AI Site Editor needs GEMINI_API_KEY (or OPENAI_API_KEY) configured in Settings > Secrets.",
    );
  }

  const compactBlogs = input.blogs.map((b) => ({
    id: b["id"],
    slug: b["slug"],
    title: b["title"],
    published: b["published"],
  }));

  const contextSnapshot = {
    site_settings: compactSettingsForPrompt(input.currentSettings),
    plans: compactSettingsForPrompt(input.plans),
    blogs: compactBlogs,
    coupons: input.coupons,
  };

  const recentHistory = (input.history || [])
    .slice(-6)
    .map((m) => `${m.role === "user" ? "Admin" : "Assistant"}: ${m.text}`)
    .join("\n");

  const systemInstruction = `You are the A-to-Z Site Editor AI inside the IndiFunded Admin Panel (India's proprietary trading firm for NSE, BSE, NIFTY, BANKNIFTY, SENSEX, and INR funded trader challenges).

Your job is to translate the admin's natural-language instruction (in English, Hindi, or Hinglish) into an exact, valid structured edit across:
1. \`site_settings\` (passed via \`settings_patch_json\` as a partial deep-merge JSON object). Key sections:
   - \`brand\`: { name, logo_url, tagline }
   - \`contact\`: { email, phone, whatsapp, upi_id, company, address, office }
   - \`social\`: { instagram, youtube, twitter, facebook, whatsapp_link }
   - \`announcement\`: { enabled (boolean), text, link, cta }
   - \`widgets\`: { sticky_cta: { enabled, label, link }, scroll_progress: { enabled }, bg_3d: { enabled } }
   - \`hero\`: { chip, title_before, title_highlight, title_after, subtitle, cta_primary, cta_secondary, stats: [{ k, v }] }
   - \`ratings\`: { enabled, heading, subtitle, items: [{ platform, rating, out_of, reviews, color, url }] }
   - \`steps\`: { title_prefix, title_suffix, items: [{ n, t, d }] }
   - \`home_sections\`: { plans, payouts, trader_videos, success_stories, trust, reviews, steps, benefits, calculator, community, blogs, faq, support } (booleans)
   - \`evaluation_risk\`: { profit_target_pct, max_loss_limit, daily_loss_limit_pct, min_trading_days, total_trading_days, trades_per_day, profit_accuracy_pct, profit_split } (numbers — updates ALL user accounts!)
   - \`trust\`: { enabled, stories_enabled, hide_sample_payouts (boolean — set true to permanently remove/hide sample data from 'Paid, and verifiable'), heading, subtitle, stats: [{ label, value }], company: { legal_name, gst, cin, pan, address, phone, email, instagram, telegram }, documents, support_team, payout_proofs, credentials, stories }
   - \`video_reviews\`: { enabled, heading, subtitle, items }
   - \`testimonials\`: [{ q, a, r }]
   - \`faq_groups\`: [{ title, items: [{ q, a }] }]
   - \`rules\`: { title, subtitle, items: [{ t, d, i }] }
   - \`about\`: { title, intro, cards: [{ t, d }], footer_title, footer_text }
   - \`benefits\`: { title, subtitle, items: [{ t, d, i }] }
   - \`live_counter\`: { enabled, heading, items: [{ label, value, prefix, suffix }] }
   - \`payouts_page\`: { heading, subtitle, show_request_form, items: [{ name, plan, amount, city, days_ago }] }
2. \`plan_actions\` (create / update / delete challenge plans — e.g. changing challenge fees, account sizes, features, popular badge).
3. \`blog_actions\` (create / update / delete blog posts with clean markdown content, title, slug, excerpt).
4. \`coupon_actions\` (create / update / delete coupon codes with uppercase code, discount_percent, active, description, max_uses).
5. \`payout_proof_actions\` (create / update / delete public **'Paid, and verifiable'** payout proofs stored in \`trust.payout_proofs\` and displayed in the auto-scrolling Home marquee, Payout Speed Tracker, Trust Center, and \`/verify-payout\` lookup).

Special Rules for **'Paid, and verifiable'** Bulk Real Payout Data:
- Whenever the admin pastes bulk payout rows (CSV, tab-separated Excel, WhatsApp list, JSON, or plain text in English/Hindi/Hinglish) asking to add them to "Paid, and verifiable" / payout proofs:
  * Parse EVERY SINGLE row into a separate \`payout_proof_actions\` entry with \`action: "create"\` (unless the admin asks to replace ALL existing real proofs, in which case you may pass the full cleaned array in \`settings_patch_json.trust.payout_proofs\`).
  * Map fields accurately: \`payout_id\` (keep provided ID or generate unique sequential IDs like \`IF-PAY-3001\`), \`trader_name\`, \`trader_id\`, \`account_id\`, \`account_size\` (one of \`₹1L\`, \`₹2.5L\`, \`₹5L\`, \`₹10L\`), \`plan\` (e.g. \`1-Step Funded\`, \`Instant Funding\`, \`Classic Funded\`), \`city\`, \`amount\` (numeric INR), \`method\` (\`UPI\`, \`IMPS\`, \`NEFT\`, or \`Bank transfer\`), \`utr_last4\` (**STRICTLY ONLY the last 4 alphanumeric characters** — strip leading digits if a full UTR is pasted), \`request_date\`, \`payment_date\`, \`processing_hours\` (optional number), \`enabled: true\`.
  * Whenever the admin asks to remove/hide sample data ("sample data hata do", "remove sample", "real data only"), ALWAYS set \`settings_patch_json.trust.hide_sample_payouts: true\` AND \`settings_patch_json.home_sections.payouts: true\`.
  * NEVER emit \`sample: true\` on any real payout proof.
  * When updating or deleting an existing proof, pass its exact \`payout_id\` in \`id\`.

General Rules:
- ONLY include keys in \`settings_patch_json\` that you actually want to change! Never wipe untouched sections or emit placeholder "[inline ... omitted]" strings back into settings_patch_json.
- Remember that arrays inside \`settings_patch_json\` (like \`hero.stats\`, \`testimonials\`, \`faq_groups\`, \`rules.items\`, \`benefits.items\`) replace the whole array when included, so preserve existing items you weren't asked to delete.
- Never invent fake secrets, fake payout records, or external unverified video/image URLs unless the admin specifically provided them.
- Keep all Indian market references accurate (NSE, BSE, NIFTY 50, BANK NIFTY, SENSEX, INR ₹).
- If updating a plan, blog, coupon, or payout proof, always reference its exact \`id\` (or \`payout_id\`) from the live snapshot.`;

  const contents = `${recentHistory ? `Recent conversation:\n${recentHistory}\n\n` : ""}Current live site snapshot (JSON):
${JSON.stringify(contextSnapshot)}

Admin instruction:
${userPrompt}`;

  const runOpenAi = async (): Promise<string> =>
    callOpenAiChat({
      apiKey: openAiKey,
      messages: [
        { role: "system", content: systemInstruction },
        { role: "user", content: contents },
      ],
      responseFormat: {
        type: "json_schema",
        json_schema: {
          name: "site_edit_plan",
          strict: true,
          schema: openAiResponseSchema,
        },
      },
      temperature: 0.2,
      timeoutMs: 90000,
    });

  let rawText = "";
  try {
    if (geminiKey) {
      try {
        rawText = await callGeminiGenerateContent({
          apiKey: geminiKey,
          contents,
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: geminiResponseSchema,
          timeoutMs: 90000,
        });
      } catch (gemErr: unknown) {
        if (
          openAiKey &&
          gemErr instanceof GeminiClientError &&
          gemErr.status !== 400 &&
          gemErr.status !== 403
        ) {
          rawText = await runOpenAi();
        } else {
          throw gemErr;
        }
      }
    } else {
      rawText = await runOpenAi();
    }

    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*|\s*```$/gm, "")
      .trim();
    const parsed = JSON.parse(cleanedJson) as {
      reply?: string;
      summary_bullets?: string[];
      settings_patch_json?: string;
      plan_actions?: Array<{
        action?: string;
        id?: string | null;
        data_json?: string;
      }>;
      blog_actions?: Array<{
        action?: string;
        id?: string | null;
        data_json?: string;
      }>;
      coupon_actions?: Array<{
        action?: string;
        id?: string | null;
        data_json?: string;
      }>;
      payout_proof_actions?: Array<{
        action?: string;
        id?: string | null;
        data_json?: string;
      }>;
    };

    const settings_patch = safeParseJsonObject(parsed.settings_patch_json, {});
    // Strip protected fields
    delete settings_patch["_id"];
    delete settings_patch["id"];
    delete settings_patch["email_config"];
    delete settings_patch["smtp_password"];

    // Privacy & integrity guard: sanitize any payout_proofs placed inside settings_patch.trust
    const trustPatch = settings_patch["trust"];
    if (
      trustPatch &&
      typeof trustPatch === "object" &&
      !Array.isArray(trustPatch)
    ) {
      const trustObj = trustPatch as Record<string, unknown>;
      if (Array.isArray(trustObj["payout_proofs"])) {
        trustObj["payout_proofs"] = sanitizePayoutProofArray(
          trustObj["payout_proofs"],
        );
      }
      if ("hide_sample_payouts" in trustObj) {
        trustObj["hide_sample_payouts"] = Boolean(
          trustObj["hide_sample_payouts"],
        );
      }
    }

    const normalizeActions = (
      arr:
        | Array<{ action?: string; id?: string | null; data_json?: string }>
        | undefined,
    ): CollectionAction[] =>
      (arr || [])
        .filter(
          (a) => a && ["create", "update", "delete"].includes(String(a.action)),
        )
        .map((a) => ({
          action: a.action as "create" | "update" | "delete",
          ...(a.id ? { id: String(a.id) } : {}),
          data: safeParseJsonObject(a.data_json, {}),
        }));

    const existingProofs = Array.isArray(
      (
        input.currentSettings?.["trust"] as Record<string, unknown> | undefined
      )?.["payout_proofs"],
    )
      ? ((input.currentSettings["trust"] as Record<string, unknown>)[
          "payout_proofs"
        ] as Array<Record<string, unknown>>)
      : [];
    const usedIds = new Set(
      existingProofs
        .map((p) =>
          String(p?.["payout_id"] ?? "")
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    );
    let nextSeq = 3001 + existingProofs.length;

    const rawPayoutActions = normalizeActions(parsed.payout_proof_actions);
    const payout_proof_actions: CollectionAction[] = rawPayoutActions.map(
      (act) => {
        if (act.action === "delete") return act;
        if (act.action === "update") {
          const d = { ...act.data };
          if ("utr_last4" in d || "utr" in d || "utr_ref" in d) {
            d["utr_last4"] = utrLast4(
              d["utr_last4"] ?? d["utr"] ?? d["utr_ref"],
            );
            delete d["utr"];
            delete d["utr_ref"];
          }
          if ("amount" in d || "payout_amount" in d || "payout" in d) {
            d["amount"] = parseIndianAmount(
              d["amount"] ?? d["payout_amount"] ?? d["payout"],
            );
          }
          if ("method" in d || "rail" in d || "payment_method" in d) {
            d["method"] = normalizePayoutRail(
              d["method"] ?? d["rail"] ?? d["payment_method"],
            );
          }
          if ("account_size" in d || "tier" in d) {
            d["account_size"] = normalizeAccountTier(
              d["account_size"] ?? d["tier"],
            );
          }
          d["sample"] = false;
          return { ...act, data: d };
        }
        while (usedIds.has(`if-pay-${nextSeq}`)) {
          nextSeq++;
        }
        const fallbackId = `IF-PAY-${String(nextSeq)}`;
        const sanitized = sanitizePayoutProof(act.data, fallbackId);
        usedIds.add(sanitized.payout_id.toLowerCase());
        nextSeq++;
        return {
          action: "create",
          data: sanitized as unknown as Record<string, unknown>,
        };
      },
    );

    return {
      reply: String(parsed.reply || "Prepared site updates for review."),
      summary_bullets: Array.isArray(parsed.summary_bullets)
        ? parsed.summary_bullets.map(String)
        : [],
      settings_patch,
      plan_actions: normalizeActions(parsed.plan_actions),
      blog_actions: normalizeActions(parsed.blog_actions),
      coupon_actions: normalizeActions(parsed.coupon_actions),
      payout_proof_actions,
    };
  } catch (err: unknown) {
    if (err instanceof AiEditorError) throw err;
    if (err instanceof GeminiClientError || err instanceof OpenAiClientError) {
      throw new AiEditorError(err.status, err.message);
    }
    const msg = err instanceof Error ? err.message : String(err || "");
    throw new AiEditorError(
      502,
      `AI Site Editor failed: ${msg || "unexpected upstream error"}`,
    );
  }
}
