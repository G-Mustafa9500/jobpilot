// Provider metadata shared by the browser (settings UI) and the server (proxy).
// Base URLs are FIXED server-side on purpose: letting users supply an arbitrary URL
// would turn our proxy into an SSRF vector.

export const PROVIDER_IDS = ["anthropic", "openai", "openrouter", "google"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export type ProviderInfo = {
  id: ProviderId;
  label: string;
  recommended?: boolean;
  defaultModel: string;
  keyHint: string;
  keysUrl: string;
  note: string;
};

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    id: "anthropic",
    label: "Anthropic (Claude)",
    recommended: true,
    defaultModel: "claude-sonnet-5-5",
    keyHint: "sk-ant-...",
    keysUrl: "https://console.anthropic.com/settings/keys",
    note: "Recommended. JobPilot's prompts are tuned and tested with Claude.",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4.1",
    keyHint: "sk-...",
    keysUrl: "https://platform.openai.com/api-keys",
    note: "Works well. Output quality may vary slightly.",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    defaultModel: "anthropic/claude-sonnet-5.5",
    keyHint: "sk-or-...",
    keysUrl: "https://openrouter.ai/keys",
    note: "One key for many models. Enter any model ID from openrouter.ai/models.",
  },
  google: {
    id: "google",
    label: "Google (Gemini)",
    defaultModel: "gemini-2.0-flash",
    keyHint: "AIza...",
    keysUrl: "https://aistudio.google.com/apikey",
    note: "Has a free tier. Good for trying JobPilot at no cost.",
  },
};

export const isProviderId = (v: unknown): v is ProviderId =>
  typeof v === "string" && (PROVIDER_IDS as readonly string[]).includes(v);
