"use client";
import { useSyncExternalStore } from "react";
import { PROVIDERS, isProviderId, type ProviderId } from "./providers";

// The user's API key lives ONLY in this browser (localStorage). JobPilot's database never stores it.
const KEY = "jobpilot.ai.v1";

export type AiSettings = { provider: ProviderId; apiKey: string; model: string };

export function loadAiSettings(): AiSettings | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<AiSettings>;
    if (!isProviderId(v.provider) || !v.apiKey || !v.model) return null;
    return { provider: v.provider, apiKey: v.apiKey, model: v.model };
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

export function aiHeaders(s: AiSettings): Record<string, string> {
  return { "x-ai-provider": s.provider, "x-ai-key": s.apiKey, "x-ai-model": s.model };
}

/** fetch wrapper that returns parsed JSON or throws an Error with the API's user-facing message. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}
