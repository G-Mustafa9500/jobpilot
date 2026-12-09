import "server-only";
import { HttpError } from "@/lib/http";
import type { ProviderId } from "./providers";

export type Credentials = { provider: ProviderId; apiKey: string; model: string };
export type ModelRequest = { system: string; user: string; maxTokens?: number; temperature?: number };

export class AiError extends HttpError {
  /** The provider's own HTTP status, before it is mapped to one we return to the user. */
  rawStatus?: number;
}

const OPENAI_COMPATIBLE: Record<Exclude<ProviderId, "anthropic">, string> = {
  openai: "https://api.openai.com/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  google: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
};

const TIMEOUT_MS = 90_000;

/** Sends one prompt to the user's chosen provider with the user's own key. */
export async function callModel(creds: Credentials, req: ModelRequest): Promise<string> {
  try {
    return await callOnce(creds, req);
  } catch (err) {
    // Some models only accept their default temperature and answer 400. Retry once without it.
    if (req.temperature !== undefined && err instanceof AiError && err.rawStatus === 400) {
      return callOnce(creds, { ...req, temperature: undefined });
    }
    throw err;
  }
}

async function callOnce(creds: Credentials, req: ModelRequest): Promise<string> {
  const maxTokens = req.maxTokens ?? 4000;
  const temp = req.temperature === undefined ? {} : { temperature: req.temperature };
  const { url, headers, body } =
    creds.provider === "anthropic"
      ? {
          url: "https://api.anthropic.com/v1/messages",
          headers: { "x-api-key": creds.apiKey, "anthropic-version": "2023-06-01" },
          body: {
            model: creds.model,
            max_tokens: maxTokens,
            ...temp,
            system: req.system,
            messages: [{ role: "user", content: req.user }],
          },
        }
      : {
          url: OPENAI_COMPATIBLE[creds.provider],
          headers: { Authorization: `Bearer ${creds.apiKey}` },
          body: {
            model: creds.model,
            max_tokens: maxTokens,
            ...temp,
            messages: [
              { role: "system", content: req.system },
              { role: "user", content: req.user },
            ],
          },
        };

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    throw new AiError(504, timedOut ? "The AI provider took too long to respond." : "Could not reach the AI provider.");
  }

  if (!res.ok) {
    const e = new AiError(mapStatus(res.status), await describeFailure(res, creds.provider));
    e.rawStatus = res.status;
    throw e;
  }

  const data: unknown = await res.json().catch(() => null);
  const text = extractText(data, creds.provider);
  if (!text) throw new AiError(502, "The AI provider returned an empty response.");
  return text;
}

function mapStatus(status: number): number {
  if (status === 401 || status === 403) return 401;
  if (status === 429) return 429;
  return 502;
}

// Never echo the provider's raw body: it can contain account details. Map to safe messages.
async function describeFailure(res: Response, provider: ProviderId): Promise<string> {
  const name = provider === "anthropic" ? "Anthropic" : provider === "google" ? "Google" : provider === "openai" ? "OpenAI" : "OpenRouter";
  if (res.status === 401 || res.status === 403) return `${name} rejected your API key. Please check it in Settings.`;
  if (res.status === 429) return `${name} rate limit or quota reached. Check your plan and credits, then try again.`;
  if (res.status === 404 || res.status === 400) return `${name} could not use this model. Check the model name in Settings.`;
  return `${name} returned an error (HTTP ${res.status}). Please try again.`;
}

function extractText(data: unknown, provider: ProviderId): string {
  const d = data as {
    content?: { type?: string; text?: string }[];
    choices?: { message?: { content?: string } }[];
  } | null;
  if (provider === "anthropic") {
    return (d?.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("").trim();
  }
  return (d?.choices?.[0]?.message?.content ?? "").trim();
}
