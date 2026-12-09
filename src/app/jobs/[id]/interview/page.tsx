"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiWithAi, loadAiSettings } from "@/lib/ai/clientStore";

type QA = { question: string; answer: string; tip: string };

function InterviewPrepPageInner() {
  const { id } = useParams<{ id: string }>();
  const [qa, setQa] = useState<QA[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/jobs/${id}/interview`)
      .then((r) => r.json())
      .then((d) => { if (d.interview) setQa(d.interview); });
  }, [id]);

  async function generate() {
    setBusy(true);
    setError("");
    const settings = loadAiSettings();
    if (!settings) {
      setBusy(false);
      setError("Add your AI API key in AI settings first.");
      return;
    }
    try {
      const d = await apiWithAi<{ interview?: QA[] }>(`/api/jobs/${id}/interview`, settings, { method: "POST" });
      setQa(d.interview ?? []);
      setOpen(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Link href={`/jobs/${id}`} className="text-sm text-zinc-400 hover:text-white">← Job detail</Link>
        <h1 className="text-xl font-semibold">Interview Prep</h1>
      </div>

      <p className="text-sm text-zinc-400">
        AI-generated practice questions and STAR-format model answers based on this job and your profile.
      </p>

      {!qa.length && (
        <button
          onClick={generate}
          disabled={busy}
          className="rounded-md bg-white text-black px-5 py-2.5 text-sm font-semibold hover:bg-zinc-200 disabled:opacity-40"
        >
          {busy ? "Generating questions…" : "Generate interview questions"}
        </button>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}

      {qa.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-zinc-500">{qa.length} questions · click to reveal answer</p>
            <button onClick={generate} disabled={busy} className="text-xs text-zinc-400 underline disabled:opacity-40">
              {busy ? "Regenerating…" : "Regenerate"}
            </button>
          </div>

          <div className="space-y-3">
            {qa.map((item, i) => (
              <div
                key={i}
                className="rounded-xl border border-zinc-800 bg-zinc-900 overflow-hidden"
              >
                <button
                  className="w-full text-left px-5 py-4 flex items-start gap-3"
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <span className="text-zinc-500 text-sm font-mono shrink-0 mt-0.5">Q{i + 1}</span>
                  <span className="text-sm font-medium text-white">{item.question}</span>
                  <span className="ml-auto text-zinc-500 shrink-0">{open === i ? "▲" : "▼"}</span>
                </button>

                {open === i && (
                  <div className="border-t border-zinc-800 px-5 py-4 space-y-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400 mb-2">Model Answer</p>
                      <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line">{item.answer}</p>
                    </div>
                    <div className="rounded-lg bg-zinc-950 border border-zinc-700 px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-widest text-amber-400 mb-1">Coach Tip</p>
                      <p className="text-xs text-zinc-400">{item.tip}</p>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function InterviewPrepPage() {
  return <Suspense><InterviewPrepPageInner /></Suspense>;
}
