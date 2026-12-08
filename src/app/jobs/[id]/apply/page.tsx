"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

interface Rule {
  label: string;
  pass: boolean;
}

interface ApplicationRecord {
  _id: string;
  status: string;
  mode: string;
  appliedAt: string;
  errorMessage?: string;
}

function ApplyPageInner() {
  const { id } = useParams<{ id: string }>();

  const [rules, setRules] = useState({
    score: "70", titles: "", locations: "", exclude: "", maxday: "10", mode: "fill",
  });
  const [checkResult, setCheckResult] = useState<{ pass: boolean; reasons: string[] } | null>(null);
  const [history, setHistory] = useState<ApplicationRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch(`/api/jobs/${id}/apply`)
      .then((r) => r.json())
      .then((d) => setHistory(d.applications ?? []));
  }, [id]);

  async function runCheck() {
    const r = await fetch(`/api/jobs/${id}/apply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules }),
    });
    const data = await r.json();
    setCheckResult({ pass: data.ok || false, reasons: data.reasons ?? [] });
    if (data.ok) {
      setMsg("Rules passed. Application recorded as filled.");
      setHistory((h) => [{ _id: data.applicationId, status: "filled", mode: rules.mode, appliedAt: new Date().toISOString() }, ...h]);
    }
  }

  async function forceApply(submitted: boolean) {
    setBusy(true);
    const r = await fetch(`/api/jobs/${id}/apply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules, force: true, submitted }),
    });
    const data = await r.json();
    setBusy(false);
    if (data.ok) {
      setMsg(submitted ? "Recorded as submitted! Kanban moved to Applied." : "Form fill recorded.");
      setHistory((h) => [{ _id: data.applicationId, status: submitted ? "submitted" : "filled", mode: rules.mode, appliedAt: new Date().toISOString() }, ...h]);
    } else {
      setMsg("Error: " + (data.error ?? "unknown"));
    }
  }

  const ruleFields: { key: keyof typeof rules; label: string; placeholder: string }[] = [
    { key: "score",     label: "Min fit score",             placeholder: "70" },
    { key: "titles",    label: "Target titles (CSV)",        placeholder: "React developer, Frontend" },
    { key: "locations", label: "Target locations (CSV)",     placeholder: "Remote, London" },
    { key: "exclude",   label: "Exclude companies (CSV)",    placeholder: "Company A, Company B" },
    { key: "maxday",    label: "Max applications / day",     placeholder: "10" },
  ];

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-8">
      <div className="flex items-center gap-3">
        <Link href={`/jobs/${id}`} className="text-sm text-zinc-400 hover:text-white">← Job detail</Link>
        <h1 className="text-xl font-semibold">Auto-Apply Engine</h1>
      </div>

      {/* Rules config */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">Rules</h2>
        {ruleFields.map(({ key, label, placeholder }) => (
          <div key={key} className="flex items-center gap-3">
            <label className="w-48 text-sm text-zinc-400 shrink-0">{label}</label>
            <input
              className="flex-1 bg-zinc-900 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white outline-none focus:border-zinc-500"
              value={rules[key]}
              placeholder={placeholder}
              onChange={(e) => setRules((r) => ({ ...r, [key]: e.target.value }))}
            />
          </div>
        ))}
        <div className="flex items-center gap-3">
          <label className="w-48 text-sm text-zinc-400 shrink-0">Mode</label>
          <select
            className="flex-1 bg-zinc-900 border border-zinc-700 rounded px-3 py-1.5 text-sm text-white outline-none"
            value={rules.mode}
            onChange={(e) => setRules((r) => ({ ...r, mode: e.target.value }))}
          >
            <option value="fill">Fill — I review and submit</option>
            <option value="auto">Auto — submit without review</option>
          </select>
        </div>
      </section>

      {/* Actions */}
      <section className="flex gap-3 flex-wrap">
        <button
          onClick={runCheck}
          disabled={busy}
          className="px-4 py-2 rounded bg-zinc-800 border border-zinc-600 text-sm hover:bg-zinc-700 disabled:opacity-40"
        >
          Check rules &amp; record fill
        </button>
        <button
          onClick={() => forceApply(true)}
          disabled={busy}
          className="px-4 py-2 rounded bg-white text-black text-sm font-medium hover:bg-zinc-200 disabled:opacity-40"
        >
          {busy ? "Recording…" : "Mark as submitted"}
        </button>
        <button
          onClick={() => forceApply(false)}
          disabled={busy}
          className="px-4 py-2 rounded bg-zinc-800 border border-zinc-600 text-sm hover:bg-zinc-700 disabled:opacity-40"
        >
          Force-record (bypass rules)
        </button>
      </section>

      {/* Rules check result */}
      {checkResult && (
        <section className={`rounded-lg border p-4 text-sm space-y-1 ${checkResult.pass ? "border-emerald-700 bg-emerald-950 text-emerald-300" : "border-amber-700 bg-amber-950 text-amber-300"}`}>
          <p className="font-semibold">{checkResult.pass ? "✓ All rules passed" : "✗ Rules not met"}</p>
          {checkResult.reasons.map((r, i) => <p key={i}>• {r}</p>)}
        </section>
      )}

      {msg && <p className="text-sm text-sky-400">{msg}</p>}

      {/* History */}
      {history.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">Application history</h2>
          {history.map((a) => (
            <div key={a._id} className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded px-4 py-2 text-sm">
              <span className={`font-medium ${a.status === "submitted" ? "text-emerald-400" : a.status === "failed" ? "text-red-400" : "text-sky-400"}`}>
                {a.status}
              </span>
              <span className="text-zinc-500 text-xs">{a.mode} · {new Date(a.appliedAt).toLocaleString()}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

export default function ApplyPage() {
  return (
    <Suspense>
      <ApplyPageInner />
    </Suspense>
  );
}
