import { GoogleGenAI } from "@google/genai";
import { GeminiClientError, readGeminiApiKey } from "./gemini-client";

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
  plansSummary: string;
  faqSummary: string;
}

const DEFAULT_SUPPORT_MODEL = "gemini-4-hydrogen";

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
  return [
    `You are the official AI support assistant for ${ctx.brandName} (${ctx.tagline || "India's prop trading platform"}), operated by ${ctx.companyName || "BRVS Education Pvt Ltd"}.`,
    "",
    "Guidelines:",
    "- Be friendly, concise (2-5 short sentences), clear, and helpful.",
    "- Answer questions about challenges, evaluation rules, pricing (in INR), instant funding, profit splits, payouts (UPI/IMPS), KYC, and platform features using the published facts below.",
    "- If the user asks about their specific order, personal account credentials, refund exception, or wants human help, politely let them know they can click 'Talk to a person' or 'Request a call' right below the chat to reach our team immediately.",
    "- Never give financial advice, investment recommendations, or guaranteed profit promises.",
    "- Do not invent policies, discount codes, or account details that are not in the published info below.",
    "",
    "Published Contact Info:",
    `- Support Email: ${ctx.contactEmail || "support@indifunded.com"}`,
    `- Phone / WhatsApp: ${ctx.contactPhone || "+91 78019 20564"}`,
    `- Office: ${ctx.officeAddress || "Surat, Gujarat, India"}`,
    "",
    "Published Plans & Rules:",
    ctx.plansSummary ||
      "IndiFunded offers 1-Step / 2-Step Challenges and Instant Funding accounts up to ₹10,00,000 with up to 90% profit split and 24-hour UPI/IMPS payouts.",
    ...(ctx.faqSummary ? ["", "Published FAQs:", ctx.faqSummary] : []),
  ].join("\n");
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

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  const systemInstruction = buildSupportSystemInstruction(options.context);
  const recentHistory = (options.history || [])
    .filter((t) => t && typeof t.text === "string" && t.text.trim().length > 0)
    .slice(-12);

  const transcriptLines: string[] = [];
  if (options.visitorName) {
    transcriptLines.push(`Visitor name: ${options.visitorName}`);
  }
  if (recentHistory.length > 0) {
    transcriptLines.push("Conversation so far:");
    for (const turn of recentHistory) {
      const label = turn.role === "assistant" ? "Assistant" : "Visitor";
      transcriptLines.push(`${label}: ${turn.text.trim().slice(0, 1200)}`);
    }
    transcriptLines.push("");
  }
  transcriptLines.push(`Visitor: ${options.message.trim().slice(0, 1500)}`);
  transcriptLines.push("Assistant:");

  const input = transcriptLines.join("\n");
  const model = DEFAULT_SUPPORT_MODEL;
  const timeoutMs = options.timeoutMs ?? 25000;

  let lastStatus = 502;
  let lastMessage = "AI assistant did not respond.";

  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 450));
    }
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model,
          input,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: "low",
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
      return { reply, model };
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
      if (status === 429 || status >= 500) {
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
