"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import {
  ApiError,
  MAX_AI_KEYS,
  aiHeaders,
  api,
  clearAiSettings,
  defaultModelFor,
  loadAiSettings,
  saveAiSettings,
  useHydrated,
} from "@/lib/ai/clientStore";
import { PROVIDERS, PROVIDER_IDS, type ProviderId } from "@/lib/ai/providers";

const field = "w-full rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100";

function AiKeysSection() {
  const [saved] = useState(loadAiSettings);
  const [provider, setProvider] = useState<ProviderId>(saved?.provider ?? "anthropic");
  const [model, setModel] = useState(saved?.model ?? defaultModelFor("anthropic"));
  const [keysText, setKeysText] = useState((saved?.apiKeys ?? []).join("\n"));
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; lines: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  const keys = [...new Set(keysText.split("\n").map((k) => k.trim()).filter(Boolean))];
  const info = PROVIDERS[provider];

  function pickProvider(p: ProviderId) {
    setProvider(p);
    setModel(defaultModelFor(p));
    setStatus(null);
  }

  async function testAndSave() {
    setStatus(null);
    if (keys.length > MAX_AI_KEYS) {
      setStatus({ kind: "error", lines: [`You can save up to ${MAX_AI_KEYS} keys.`] });
      return;
    }
    if (keys.some((k) => k.length < 8 || k.length > 400)) {
      setStatus({ kind: "error", lines: ["One of the keys looks invalid (too short or too long)."] });
      return;
    }

    setBusy(true);
    const draft = { provider, apiKeys: keys, model: model.trim() };
    const usable: string[] = [];
    const lines: string[] = [];
    for (let i = 0; i < keys.length; i++) {
      try {
        await api("/api/ai/test", { method: "POST", headers: aiHeaders(draft, keys[i]) });
        usable.push(keys[i]);
        lines.push(`Key ${i + 1}: works`);
      } catch (err) {
        if (err instanceof ApiError && err.status === 429) {
          usable.push(keys[i]); // valid, just out of quota right now
          lines.push(`Key ${i + 1}: valid but at its limit right now (saved)`);
        } else {
          lines.push(`Key ${i + 1}: ${err instanceof Error ? err.message : "failed"} (not saved)`);
        }
      }
    }
    setBusy(false);

    if (usable.length === 0) {
      setStatus({ kind: "error", lines });
      return;
    }
    saveAiSettings({ provider, apiKeys: usable, model: model.trim() });
    setKeysText(usable.join("\n"));
    setStatus({
      kind: "ok",
      lines: [
        `Saved ${usable.length} key${usable.length > 1 ? "s" : ""} in this browser. When one hits its limit, JobPilot switches to the next automatically.`,
        ...lines,
      ],
    });
  }

  function remove() {
    clearAiSettings();
    setKeysText("");
    setStatus({ kind: "ok", lines: ["Your API keys were removed from this browser."] });
  }

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">AI keys</h2>
      <p className="text-sm text-zinc-400">
        JobPilot uses your own AI account. Keys are stored only in this browser and sent to the provider through our
        server for each request; they are never saved or logged. Add as many keys as you like, one per line.
      </p>

      <div className="space-y-4 rounded-lg border border-zinc-800 bg-zinc-900 p-4">
        <label className="block text-sm text-zinc-300">
          Provider
          <select value={provider} onChange={(e) => pickProvider(e.target.value as ProviderId)} className={`mt-1 ${field}`}>
            {PROVIDER_IDS.map((id) => (
              <option key={id} value={id}>
                {PROVIDERS[id].label}
                {PROVIDERS[id].recommended ? " (recommended)" : ""}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-zinc-500">{info.note}</span>
        </label>

        <label className="block text-sm text-zinc-300">
          Model
          <input value={model} onChange={(e) => setModel(e.target.value)} spellCheck={false} className={`mt-1 font-mono ${field}`} />
        </label>

        <label className="block text-sm text-zinc-300">
          API keys (one per line)
          <textarea
            value={keysText}
            onChange={(e) => setKeysText(e.target.value)}
            placeholder={`${info.keyHint}\n${info.keyHint}`}
            rows={4}
            autoComplete="off"
            spellCheck={false}
            className={`mt-1 font-mono ${field} ${show ? "" : "[-webkit-text-security:disc]"}`}
          />
          <span className="mt-1 flex items-center justify-between text-xs text-zinc-500">
            <a href={info.keysUrl} target="_blank" rel="noreferrer" className="underline">
              Get a {info.label} key
            </a>
            <button type="button" onClick={() => setShow((s) => !s)} className="underline">
              {show ? "Hide keys" : "Show keys"}
            </button>
          </span>
        </label>

        {status && (
          <div role="status" className={`space-y-1 text-sm ${status.kind === "ok" ? "text-emerald-400" : "text-red-400"}`}>
            {status.lines.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            onClick={testAndSave}
            disabled={busy || keys.length === 0 || !model.trim()}
            className="rounded-md bg-white px-4 py-2 text-sm font-medium text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            {busy ? "Testing…" : keys.length > 1 ? `Test and save ${keys.length} keys` : "Test and save"}
          </button>
          <button onClick={remove} className="rounded-md border border-zinc-600 px-4 py-2 text-sm hover:bg-zinc-800">
            Remove keys
          </button>
        </div>
      </div>
    </section>
  );
}

function SettingsContent() {
  const hydrated = useHydrated();
  const params = useSearchParams();
  const gmailStatus = params.get("gmail");
  const [gmailEmail, setGmailEmail] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/gmail/status")
      .then((r) => r.json())
      .then((d) => { if (d.email) setGmailEmail(d.email); })
      .catch(() => {});
  }, []);

  return (
    <div className="max-w-xl space-y-8">
      <h1 className="text-xl font-semibold">Settings</h1>

      {hydrated && <AiKeysSection />}

      {/* Desktop App */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">Desktop App</h2>
        <p className="text-sm text-zinc-400">
          JobPilot Desktop searches LinkedIn, Indeed, Glassdoor &amp; Bayt with your own logins, scores each job against your profile, and
          can run hands-free with one click. It needs your AI key(s) too — add them in the app&apos;s Settings.
        </p>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 space-y-3">
          <div className="flex flex-wrap gap-3">
            <a
              href="https://github.com/G-Mustafa9500/jobpilot/releases/latest/download/JobPilot-portable.zip"
              className="inline-flex items-center gap-2 rounded-md bg-white text-black px-4 py-2 text-sm font-medium hover:bg-zinc-200"
            >
              ⬇ Download for Windows (portable .zip)
            </a>
          </div>
          <p className="text-xs text-zinc-500">
            Mac / Linux: run from source:{" "}
            <code className="bg-zinc-800 px-1.5 py-0.5 rounded text-zinc-300">
              cd desktop &amp;&amp; npm install &amp;&amp; npm start
            </code>
          </p>
        </div>
      </section>

      {/* Gmail */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">Gmail Integration</h2>
        <p className="text-sm text-zinc-400">
          Connect your Gmail so JobPilot can detect interview invites, offers, and rejections automatically and update your Kanban board.
        </p>

        {gmailStatus === "ok" && (
          <div className="rounded-lg border border-emerald-700 bg-emerald-950 px-4 py-2 text-sm text-emerald-300">
            Gmail connected successfully!
          </div>
        )}
        {gmailStatus === "error" && (
          <div className="rounded-lg border border-red-700 bg-red-950 px-4 py-2 text-sm text-red-300">
            Connection failed. Check your Google OAuth credentials in <code>.env.local</code>.
          </div>
        )}

        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 space-y-3">
          {gmailEmail ? (
            <div className="flex items-center gap-3">
              <span className="text-sm text-zinc-300">Connected as <strong className="text-white">{gmailEmail}</strong></span>
              <span className="text-xs bg-emerald-900 text-emerald-400 px-2 py-0.5 rounded-full">Active</span>
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Not connected</p>
          )}
          <a
            href="/api/auth/gmail"
            className="inline-block rounded-md bg-white text-black px-4 py-2 text-sm font-medium hover:bg-zinc-200"
          >
            {gmailEmail ? "Reconnect Gmail" : "Connect Gmail"}
          </a>
        </div>

        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-xs text-zinc-500 space-y-1">
          <p className="font-medium text-zinc-400">Setup required (one-time)</p>
          <p>1. Go to <strong>console.cloud.google.com</strong> → Create a project</p>
          <p>2. Enable <strong>Gmail API</strong> + <strong>People API</strong></p>
          <p>3. Create OAuth 2.0 credentials (Web application)</p>
          <p>4. Add redirect URI: <code>http://localhost:3000/api/auth/gmail/callback</code></p>
          <p>5. Add to <code>.env.local</code>:</p>
          <pre className="bg-zinc-900 rounded p-2 mt-1 text-zinc-300 overflow-x-auto">{`GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/gmail/callback`}</pre>
        </div>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-zinc-500">Loading…</div>}>
      <AppShell>
        <SettingsContent />
      </AppShell>
    </Suspense>
  );
}
