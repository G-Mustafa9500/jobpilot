"use client";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  aiHeaders,
  api,
  clearAiSettings,
  defaultModelFor,
  loadAiSettings,
  useHydrated,
  saveAiSettings,
} from "@/lib/ai/clientStore";
import { PROVIDERS, PROVIDER_IDS, type ProviderId } from "@/lib/ai/providers";

export default function SettingsPage() {
  const hydrated = useHydrated();
  return <AppShell>{hydrated ? <SettingsForm /> : null}</AppShell>;
}

function SettingsForm() {
  const [saved] = useState(loadAiSettings);
  const [provider, setProvider] = useState<ProviderId>(saved?.provider ?? "anthropic");
  const [apiKey, setApiKey] = useState(saved?.apiKey ?? "");
  const [model, setModel] = useState(saved?.model ?? defaultModelFor("anthropic"));
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  function pickProvider(p: ProviderId) {
    setProvider(p);
    setModel(defaultModelFor(p));
    setStatus(null);
  }

  async function testAndSave() {
    setStatus(null);
    const settings = { provider, apiKey: apiKey.trim(), model: model.trim() };
    setBusy(true);
    try {
      await api("/api/ai/test", { method: "POST", headers: aiHeaders(settings) });
      saveAiSettings(settings);
      setStatus({ kind: "ok", text: "Connected. Your settings are saved in this browser." });
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : "Connection failed." });
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    clearAiSettings();
    setApiKey("");
    setStatus({ kind: "ok", text: "Your API key was removed from this browser." });
  }

  const info = PROVIDERS[provider];

  return (
    <>
      <h1 className="text-2xl font-semibold">AI settings</h1>
      <p className="mt-1 max-w-2xl text-sm text-neutral-500">
        JobPilot works with your own AI account, so you stay in control of cost and data. Your key is stored only in this
        browser. It is sent to the AI provider through our server for each request and is never saved or logged.
      </p>

      <fieldset className="mt-6 grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">AI provider</legend>
        {PROVIDER_IDS.map((id) => (
          <label
            key={id}
            className={`cursor-pointer rounded-lg border p-4 text-sm ${provider === id ? "border-black ring-1 ring-black dark:border-white dark:ring-white" : "border-neutral-300 dark:border-neutral-700"}`}
          >
            <input type="radio" name="provider" className="sr-only" checked={provider === id} onChange={() => pickProvider(id)} />
            <span className="flex items-center gap-2 font-medium">
              {PROVIDERS[id].label}
              {PROVIDERS[id].recommended && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">Recommended</span>
              )}
            </span>
            <span className="mt-1 block text-neutral-500">{PROVIDERS[id].note}</span>
          </label>
        ))}
      </fieldset>

      <div className="mt-6 max-w-xl space-y-4">
        <label className="block text-sm font-medium">
          API key
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={info.keyHint}
            autoComplete="off"
            spellCheck={false}
            className="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 font-mono"
          />
          <a href={info.keysUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs font-normal underline">
            Get a {info.label} key
          </a>
        </label>
        <label className="block text-sm font-medium">
          Model
          <input
            value={model}
            onChange={(e) => setModel(e.target.value)}
            spellCheck={false}
            className="mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 font-mono"
          />
          <span className="mt-1 block text-xs font-normal text-neutral-500">
            Any model your account can use. If a model name changes, update it here.
          </span>
        </label>

        {status && (
          <p role="status" className={`text-sm ${status.kind === "ok" ? "text-emerald-700" : "text-red-600"}`}>
            {status.text}
          </p>
        )}

        <div className="flex gap-3">
          <button
            onClick={testAndSave}
            disabled={busy || apiKey.trim().length < 8 || !model.trim()}
            className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {busy ? "Testing..." : "Test and save"}
          </button>
          <button onClick={remove} className="rounded-md border border-neutral-300 px-4 py-2 text-sm dark:border-neutral-700">
            Remove key
          </button>
        </div>
      </div>
    </>
  );
}
