import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, ThinkingLevel, type Schema } from "@google/genai";

export class GeminiClientError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function readGeminiApiKey(): string {
  const direct = String(process.env["GEMINI_API_KEY"] || "").trim();
  if (direct && !/^MY_/i.test(direct)) return direct;
  if (!process.env["VITEST"]) {
    for (const fileName of [".env", ".env.local"]) {
      try {
        const p = path.resolve(process.cwd(), fileName);
        if (!fs.existsSync(p)) continue;
        const raw = fs.readFileSync(p, "utf8");
        for (const line of raw.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const eq = trimmed.indexOf("=");
          if (eq <= 0) continue;
          const k = trimmed.slice(0, eq).trim();
          if (k !== "GEMINI_API_KEY") continue;
          let v = trimmed.slice(eq + 1).trim();
          if (
            (v.startsWith('"') && v.endsWith('"')) ||
            (v.startsWith("'") && v.endsWith("'"))
          ) {
            v = v.slice(1, -1).trim();
          }
          if (v && !/^MY_/i.test(v)) return v;
        }
      } catch {
        // ignore unreadable env file
      }
    }
  }
  return "";
}

export function getGeminiModel(): string {
  const configured = String(process.env["GEMINI_MODEL"] || "").trim();
  if (configured) return configured;
  return "gemini-4-hydrogen";
}

function getErrorStatus(err: unknown): number {
  if (!err || typeof err !== "object") return 0;
  const e = err as Record<string, unknown>;
  if (typeof e["status"] === "number") return e["status"];
  if (typeof e["code"] === "number") return e["code"];
  const msg = String(e["message"] || "");
  if (/429|RESOURCE_EXHAUSTED|rate.?limit|too many requests|quota/i.test(msg)) {
    return 429;
  }
  if (/403|PERMISSION_DENIED/i.test(msg)) return 403;
  if (/401|UNAUTHENTICATED/i.test(msg)) return 401;
  if (/400|API_KEY_INVALID|INVALID_ARGUMENT/i.test(msg)) return 400;
  if (/404|NOT_FOUND/i.test(msg)) return 404;
  if (/503|UNAVAILABLE|overloaded/i.test(msg)) return 503;
  if (/504|timeout|aborted|ETIMEDOUT/i.test(msg)) return 504;
  if (/500|INTERNAL/i.test(msg)) return 500;
  return 0;
}

function isRetryableStatus(status: number, msg: string): boolean {
  if (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return true;
  }
  return /timeout|timed out|ECONNRESET|ENOTFOUND|fetch failed|network|unavailable|overloaded|busy|rate/i.test(
    msg,
  );
}

function resolveThinkingLevel(model: string): ThinkingLevel | undefined {
  if (model === "gemini-3.1-flash-lite") {
    return ThinkingLevel.MINIMAL;
  }
  if (
    model === "gemini-4-hydrogen" ||
    model === "gemini-4-neon" ||
    model === "gemini-4-argon" ||
    model === "gemini-4-carbon"
  ) {
    return ThinkingLevel.LOW;
  }
  return undefined;
}

export type GeminiInlinePart = {
  inlineData: {
    mimeType: string;
    data: string;
  };
};

export type GeminiTextPart = {
  text: string;
};

export type GeminiContents =
  | string
  | {
      parts: Array<GeminiInlinePart | GeminiTextPart>;
    };

export async function callGeminiGenerateContent(options: {
  apiKey?: string;
  model?: string;
  contents: GeminiContents;
  systemInstruction?: string;
  responseMimeType?: "application/json" | "text/plain";
  responseSchema?: Schema;
  timeoutMs?: number;
}): Promise<string> {
  const apiKey = String(options.apiKey ?? readGeminiApiKey()).trim();
  if (!apiKey) {
    throw new GeminiClientError(
      503,
      "GEMINI_API_KEY is not configured. Add it in Settings > Secrets.",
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

  const primaryModel = options.model || getGeminiModel();
  const candidates: Array<{ model: string; waitMs: number }> = [
    { model: primaryModel, waitMs: 0 },
    { model: "gemini-3.1-flash-lite", waitMs: 350 },
    { model: primaryModel, waitMs: 900 },
    { model: "gemini-3.1-flash-lite", waitMs: 1200 },
  ];

  // Deduplicate if primaryModel is already gemini-3.1-flash-lite while keeping retries
  const attempts =
    primaryModel === "gemini-3.1-flash-lite"
      ? [
          { model: "gemini-3.1-flash-lite", waitMs: 0 },
          { model: "gemini-3.1-flash-lite", waitMs: 500 },
          { model: "gemini-3.1-flash-lite", waitMs: 1200 },
        ]
      : candidates;

  const timeoutMs = options.timeoutMs ?? 55000;
  let lastStatus = 502;
  let lastMessage = "AI service did not respond.";

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (!attempt) continue;
    const { model, waitMs } = attempt;
    if (waitMs > 0) {
      const jitter = Math.floor(Math.random() * 200);
      await new Promise((r) => setTimeout(r, waitMs + jitter));
    }

    const thinkingLevel = resolveThinkingLevel(model);
    const config: Record<string, unknown> = {};
    if (options.systemInstruction) {
      config["systemInstruction"] = options.systemInstruction;
    }
    if (options.responseMimeType) {
      config["responseMimeType"] = options.responseMimeType;
    }
    if (options.responseSchema) {
      config["responseSchema"] = options.responseSchema;
    }
    if (thinkingLevel) {
      config["thinkingConfig"] = { thinkingLevel };
    }

    try {
      const result = await Promise.race([
        ai.models.generateContent({
          model,
          contents: options.contents,
          config,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () =>
              reject(new GeminiClientError(504, "Gemini request timed out.")),
            timeoutMs,
          ),
        ),
      ]);

      const text = String(result?.text ?? "").trim();
      if (!text) {
        lastStatus = 502;
        lastMessage = "AI returned an empty response.";
        continue;
      }
      return text;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err || "");
      const status = getErrorStatus(err);
      lastStatus = status || 502;
      lastMessage = msg || "Gemini request failed.";

      if (status === 401 || status === 403 || /API_KEY_INVALID/i.test(msg)) {
        throw new GeminiClientError(
          status === 403 ? 403 : 400,
          "Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.",
        );
      }

      if (status === 404 && i < attempts.length - 1) {
        // Fallback immediately to next candidate model
        continue;
      }

      if (isRetryableStatus(status, msg) && i < attempts.length - 1) {
        continue;
      }

      if (status === 400) {
        throw new GeminiClientError(
          400,
          `AI request rejected: ${msg.slice(0, 220)}`,
        );
      }
      break;
    }
  }

  if (lastStatus === 429) {
    throw new GeminiClientError(
      429,
      "AI rate quota reached. Please verify your GEMINI_API_KEY quota in Settings > Secrets or retry shortly.",
    );
  }
  if (lastStatus === 504) {
    throw new GeminiClientError(
      504,
      "AI request timed out. Try a shorter command or retry.",
    );
  }
  throw new GeminiClientError(
    lastStatus >= 400 ? lastStatus : 502,
    `Gemini AI request failed: ${lastMessage.slice(0, 220)}`,
  );
}

export function parseImageDataUrl(dataUrl: string): {
  mimeType: string;
  data: string;
} | null {
  const m = String(dataUrl || "").match(
    /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/,
  );
  if (!m || !m[1] || !m[2]) return null;
  return { mimeType: m[1], data: m[2].replace(/\s+/g, "") };
}
