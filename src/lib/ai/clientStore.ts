"use client";
import { useSyncExternalStore } from "react";
import { PROVIDERS, isProviderId, type ProviderId } from "./providers";

// The user's API keys live ONLY in this browser (localStorage). JobPilot's database never stores them.
const KEY = "jobpilot.ai.v1";

export const MAX_AI_KEYS = 20;

export type AiSettings = { provider: ProviderId; apiKeys: string[]; model: string };

/** Reads saved settings. Accepts the older single-key format ({ apiKey }) and upgrades it on the fly. */
export function loadAiSettings(): AiSettings | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { provider?: unknown; apiKey?: unknown; apiKeys?: unknown; model?: unknown };
    const keys = Array.isArray(v.apiKeys)
      ? v.apiKeys.filter((k): k is string => typeof k === "string" && k.length >= 8)
      : typeof v.apiKey === "string" && v.apiKey
        ? [v.apiKey]
        : [];
    if (!isProviderId(v.provider) || keys.length === 0 || typeof v.model !== "string" || !v.model) return null;
    return { provider: v.provider, apiKeys: keys.slice(0, MAX_AI_KEYS), model: v.model };
  } catch {
    return null;
  }
}

export const saveAiSettings = (s: AiSettings) => window.localStorage.setItem(KEY, JSON.stringify(s));
export const clearAiSettings = () => window.localStorage.removeItem(KEY);
const noopSubscribe = () => () => undefined;
/** False during server render and hydration, true afterwards. Lets pages read localStorage safely. */
export const useHydrated = () =>
  useSyncExternalStore(noopSubscribe, () => true, () => false);

export const defaultModelFor = (p: ProviderId) => PROVIDERS[p].defaultModel;

export function aiHeaders(s: AiSettings, apiKey: string = s.apiKeys[0]): Record<string, string> {
  return { "x-ai-provider": s.provider, "x-ai-key": apiKey, "x-ai-model": s.model };
}

/** An API failure whose message is safe to show to the user. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** fetch wrapper that returns parsed JSON or throws an ApiError with the API's user-facing message. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status);
  return data;
}

// Keys that recently hit a limit are skipped for a while. Kept in memory only (never persisted).
const RATE_LIMIT_COOLDOWN_MS = 15 * 60_000;
const REJECTED_KEY_COOLDOWN_MS = 24 * 60 * 60_000;
const cooldownUntil = new Map<string, number>();

/**
 * Like api(), for requests that call the AI provider. Tries the saved keys in order and moves to the
 * next one when a key is rate-limited (429) or rejected by the provider, so one exhausted key does not
 * stop the user. Other errors (bad input, not signed in, ...) are thrown straight away.
 */
export async function apiWithAi<T>(url: string, ai: AiSettings, init?: RequestInit): Promise<T> {
  const now = Date.now();
  const ready = ai.apiKeys.filter((k) => (cooldownUntil.get(k) ?? 0) <= now);
  const keys = ready.length > 0 ? ready : ai.apiKeys; // everything cooling down: try anyway
  let last: ApiError | null = null;

  for (const key of keys) {
    try {
      return await api<T>(url, { ...init, headers: { ...(init?.headers ?? {}), ...aiHeaders(ai, key) } });
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      if (err.status === 429) cooldownUntil.set(key, now + RATE_LIMIT_COOLDOWN_MS);
      else if (err.status === 401 && /API key/i.test(err.message)) cooldownUntil.set(key, now + REJECTED_KEY_COOLDOWN_MS);
      else throw err;
      last = err;
    }
  }

  if (last && keys.length > 1) {
    throw new ApiError(`All ${keys.length} of your API keys are rate-limited or invalid. ${last.message}`, last.status);
  }
  throw last ?? new ApiError("Something went wrong. Please try again.", 500);
}
