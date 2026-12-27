import { GoogleGenAI } from "@google/genai";
import { GeminiClientError, readGeminiApiKey } from "./gemini-client";
import { buildSupportKnowledgeBase } from "./support-chat-kb";

export interface SupportChatTurn {
  role: "user" | "assistant";
  text: string;
  time?: string;
}

export interface SupportChatContext {
  brandName: string;
  tagline: string;
  contactEmail: string;
  contactPhone: string;
  companyName: string;
  officeAddress: string;
  website?: string;
  plansSummary: string;
  rulesSummary?: string;
  faqSummary: string;
}

const DEFAULT_SUPPORT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_SUPPORT_MODEL = "gemini-helium";

let cachedClientKey = "";
let cachedClient: GoogleGenAI | null = null;
let cachedInstructionKey = "";
let cachedInstructionValue = "";

function getSupportAiClient(apiKey: string): GoogleGenAI {
  if (cachedClient && cachedClientKey === apiKey) return cachedClient;
  cachedClientKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedClient;
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== "object") return "";
  const obj = interaction as Record<string, unknown>;
  if (typeof obj["output_text"] === "string" && obj["output_text"].trim()) {
    return obj["output_text"].trim();
  }
  const steps = obj["steps"];
  if (Array.isArray(steps)) {
    const parts: string[] = [];
    for (const step of steps) {
      if (!step || typeof step !== "object") continue;
      const s = step as Record<string, unknown>;
      if (s["type"] === "model_output" && Array.isArray(s["content"])) {
        for (const block of s["content"]) {
          if (
            block &&
            typeof block === "object" &&
            (block as Record<string, unknown>)["type"] === "text" &&
            typeof (block as Record<string, unknown>)["text"] === "string"
          ) {
            parts.push((block as Record<string, unknown>)["text"] as string);
          }
        }
      }
    }
    const joined = parts.join("").trim();
    if (joined) return joined;
  }
  return "";
}

function getErrorStatus(err: unknown): number {
  if (!err || typeof err !== "object") return 0;
  const e = err as Record<string, unknown>;
  if (typeof e["status"] === "number") return e["status"];
  if (typeof e["code"] === "number") return e["code"];
  const msg = String(e["message"] || "");
  if (/429|RESOURCE_EXHAUSTED|quota|rate/i.test(msg)) return 429;
  if (/403|PERMISSION_DENIED/i.test(msg)) return 403;
  if (/401|UNAUTHENTICATED/i.test(msg)) return 401;
  if (/400|API_KEY_INVALID|INVALID_ARGUMENT/i.test(msg)) return 400;
  if (/404|NOT_FOUND/i.test(msg)) return 404;
  if (/503|UNAVAILABLE|overloaded/i.test(msg)) return 503;
  if (/504|timeout|aborted|ETIMEDOUT/i.test(msg)) return 504;
  return 0;
}

export function buildSupportSystemInstruction(ctx: SupportChatContext): string {
  const key = JSON.stringify([
    ctx.brandName || "",
    ctx.tagline || "",
    ctx.contactEmail || "",
    ctx.contactPhone || "",
    ctx.companyName || "",
    ctx.officeAddress || "",
    ctx.website || "",
    ctx.plansSummary || "",
    ctx.rulesSummary || "",
    ctx.faqSummary || "",
  ]);
  if (cachedInstructionValue && cachedInstructionKey === key) {
    return cachedInstructionValue;
  }

  const brand = ctx.brandName || "IndiFunded";
  const kb = buildSupportKnowledgeBase({
    brandName: brand,
    companyName: ctx.companyName,
    contactEmail: ctx.contactEmail,
    contactPhone: ctx.contactPhone,
    officeAddress: ctx.officeAddress,
    website: ctx.website || "indifunded.com",
  });

  const instruction = [
    `You are the official AI support assistant for ${brand} (${ctx.tagline || "India's prop trading platform"}), operated by ${ctx.companyName || "BRVS Education Pvt Ltd"}.`,
    "",
    "Strict Answer Guidelines:",
    "- Always reply in the SAME language the user uses (English, Hindi, or Hinglish). Keep Hindi/Hinglish clear, natural, and respectful.",
    "- Be fast, concise, and direct: answer in 1-3 short sentences (or up to 5 brief bullet points for rules/numbers).",
    "- Use the Official Policies, Rules, Guides, FAQs, and Live Site Plans below as your single source of truth. Cover any question from Terms & Conditions, Privacy Policy, Refund & Cancellation Policy, Shipping & Delivery Policy, Programme Rules, FAQs, or Guides accurately.",
    `- Always refer to the brand as "${brand}" (never say "IndieFunded" or mention any other company's CIN/GSTIN/address/email/phone).`,
    "- If asked about a personal order, account credentials, payment UTR check, refund exception, or live human help, tell them to click 'Talk to a person' or 'Request a call' right below the chat so the team can help immediately.",
    "- Never give financial advice, stock tips, trading signals, or guaranteed profit promises.",
    "- Never invent discount codes, CIN/GSTIN numbers, or policies that are not listed below.",
    "",
    kb,
    "",
    "## Live Site Plans & Pricing (Current Website Catalog)",
    ctx.plansSummary ||
      `${brand} offers Classic Challenges, 1-Step / 2-Step Challenges, and Instant Funding accounts with INR pricing and UPI/IMPS payouts.`,
    ...(ctx.rulesSummary
      ? ["", "## Live Website General Rules", ctx.rulesSummary]
      : []),
    ...(ctx.faqSummary ? ["", "## Live Website FAQs", ctx.faqSummary] : []),
  ].join("\n");

  cachedInstructionKey = key;
  cachedInstructionValue = instruction;
  return instruction;
}

function buildSupportInput(
  message: string,
  history: SupportChatTurn[],
  visitorName?: string,
): string {
  const recentHistory = (history || [])
    .filter((t) => t && typeof t.text === "string" && t.text.trim().length > 0)
    .slice(-6);

  const transcriptLines: string[] = [];
  if (visitorName) {
    transcriptLines.push(`Visitor name: ${visitorName}`);
  }
  if (recentHistory.length > 0) {
    transcriptLines.push("Recent chat:");
    for (const turn of recentHistory) {
      const label = turn.role === "assistant" ? "Assistant" : "Visitor";
      transcriptLines.push(`${label}: ${turn.text.trim().slice(0, 600)}`);
    }
    transcriptLines.push("");
  }
  transcriptLines.push(`Visitor: ${message.trim().slice(0, 1200)}`);
  transcriptLines.push("Assistant:");
  return transcriptLines.join("\n");
}

function getSupportAttempts() {
  return [
    { model: DEFAULT_SUPPORT_MODEL, waitMs: 0 },
    { model: FALLBACK_SUPPORT_MODEL, waitMs: 100 },
  ];
}

export async function generateSupportChatReply(options: {
  message: string;
  history: SupportChatTurn[];
  visitorName?: string;
  context: SupportChatContext;
  timeoutMs?: number;
}): Promise<{ reply: string; model: string }> {
  const apiKey = readGeminiApiKey();
  if (!apiKey) {
    throw new GeminiClientError(
      503,
      "AI assistant is temporarily unavailable. Click 'Talk to a person' below to message our support team directly.",
    );
  }

  const ai = getSupportAiClient(apiKey);
  const systemInstruction = buildSupportSystemInstruction(options.context);
  const input = buildSupportInput(
    options.message,
    options.history,
    options.visitorName,
  );
  const timeoutMs = options.timeoutMs ?? 12000;
  const attempts = getSupportAttempts();

  let lastStatus = 502;
  let lastMessage = "AI assistant did not respond.";

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (!attempt) continue;
    if (attempt.waitMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.waitMs));
    }
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model: attempt.model,
          input,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: "minimal",
          },
          store: false,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new GeminiClientError(504, "AI assistant timed out.")),
            timeoutMs,
          ),
        ),
      ]);

      const reply = extractInteractionText(interaction);
      if (!reply) {
        lastStatus = 502;
        lastMessage = "AI assistant returned an empty response.";
        continue;
      }
      return { reply, model: attempt.model };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err || "");
      const status = getErrorStatus(err);
      lastStatus = status || 502;
      lastMessage = msg || "AI assistant request failed.";

      if (status === 401 || status === 403 || /API_KEY_INVALID/i.test(msg)) {
        throw new GeminiClientError(
          503,
          "AI assistant is currently unavailable. Click 'Talk to a person' below to reach our team directly.",
        );
      }
      if (status === 404 || status === 429 || status >= 500) {
        continue;
      }
      break;
    }
  }

  throw new GeminiClientError(
    lastStatus >= 400 ? lastStatus : 502,
    lastStatus === 429
      ? "Our AI assistant is busy right now. Please retry in a moment or click 'Talk to a person' below."
      : `Could not reach AI assistant (${lastMessage.slice(0, 120)}). You can click 'Talk to a person' below anytime.`,
  );
}

export async function* streamSupportChatReply(options: {
  message: string;
  history: SupportChatTurn[];
  visitorName?: string;
  context: SupportChatContext;
  timeoutMs?: number;
}): AsyncGenerator<
  { type: "delta"; text: string } | { type: "done"; model: string }
> {
  const apiKey = readGeminiApiKey();
  if (!apiKey) {
    throw new GeminiClientError(
      503,
      "AI assistant is temporarily unavailable. Click 'Talk to a person' below to message our support team directly.",
    );
  }

  const ai = getSupportAiClient(apiKey);
  const systemInstruction = buildSupportSystemInstruction(options.context);
  const input = buildSupportInput(
    options.message,
    options.history,
    options.visitorName,
  );
  const timeoutMs = options.timeoutMs ?? 12000;
  const attempts = getSupportAttempts();

  let lastStatus = 502;
  let lastMessage = "AI assistant did not respond.";

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (!attempt) continue;
    if (attempt.waitMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.waitMs));
    }

    let emittedAny = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const stream = await Promise.race([
        ai.interactions.create({
          model: attempt.model,
          input,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: "minimal",
          },
          stream: true,
          store: false,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new GeminiClientError(504, "AI assistant timed out.")),
            timeoutMs,
          );
        }),
      ]);
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }

      for await (const event of stream as AsyncIterable<unknown>) {
        if (!event || typeof event !== "object") continue;
        const ev = event as Record<string, unknown>;
        if (ev["event_type"] === "step.delta") {
          const delta = ev["delta"] as Record<string, unknown> | undefined;
          if (
            delta &&
            delta["type"] === "text" &&
            typeof delta["text"] === "string" &&
            delta["text"].length > 0
          ) {
            emittedAny = true;
            yield { type: "delta", text: delta["text"] };
          }
        }
      }

      if (emittedAny) {
        yield { type: "done", model: attempt.model };
        return;
      }
      lastStatus = 502;
      lastMessage = "AI assistant returned an empty response.";
    } catch (err: unknown) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const msg = err instanceof Error ? err.message : String(err || "");
      const status = getErrorStatus(err);
      lastStatus = status || 502;
      lastMessage = msg || "AI assistant request failed.";

      if (emittedAny) {
        yield { type: "done", model: attempt.model };
        return;
      }
      if (status === 401 || status === 403 || /API_KEY_INVALID/i.test(msg)) {
        throw new GeminiClientError(
          503,
          "AI assistant is currently unavailable. Click 'Talk to a person' below to reach our team directly.",
        );
      }
      if (status === 404 || status === 429 || status >= 500) {
        continue;
      }
      break;
    }
  }

  throw new GeminiClientError(
    lastStatus >= 400 ? lastStatus : 502,
    lastStatus === 429
      ? "Our AI assistant is busy right now. Please retry in a moment or click 'Talk to a person' below."
      : `Could not reach AI assistant (${lastMessage.slice(0, 120)}). You can click 'Talk to a person' below anytime.`,
  );
}
