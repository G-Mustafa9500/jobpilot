"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

function SettingsContent() {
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
    <div className="max-w-xl mx-auto p-6 space-y-8">
      <h1 className="text-xl font-semibold">Settings</h1>

      {/* Desktop App */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">Desktop App</h2>
        <p className="text-sm text-zinc-400">
          JobPilot Desktop searches LinkedIn &amp; Indeed using your real browser session — no API keys needed. Auto-fills job applications for you.
        </p>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 space-y-3">
          <div className="flex flex-wrap gap-3">
            <a
              href="https://github.com/G-Mustafa9500/jobpilot/releases/latest/download/JobPilot-portable.zip"
              className="inline-flex items-center gap-2 rounded-md bg-white text-black px-4 py-2 text-sm font-medium hover:bg-zinc-200"
            >
              ⬇ Download for Windows (.exe)
            </a>
            <a
              href="https://github.com/G-Mustafa9500/jobpilot/releases/latest/download/JobPilot-portable.zip"
              className="inline-flex items-center gap-2 rounded-md border border-zinc-600 px-4 py-2 text-sm font-medium hover:bg-zinc-800"
            >
              ⬇ Download for Mac (.dmg)
            </a>
          </div>
          <p className="text-xs text-zinc-500">
            Or run from source:{" "}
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
      <SettingsContent />
    </Suspense>
  );
}
