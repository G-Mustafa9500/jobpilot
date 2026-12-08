"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { aiHeaders, api, loadAiSettings, useHydrated } from "@/lib/ai/clientStore";
import type { TailorResult } from "@/lib/tailorSchema";

export default function TailorPage() {
  const hydrated = useHydrated();
  return <AppShell>{hydrated ? <Tailor /> : null}</AppShell>;
}

function Tailor() {
  const { id } = useParams<{ id: string }>();
  const [ai] = useState(loadAiSettings);
  const [tailor, setTailor] = useState<TailorResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<{ tailor: TailorResult | null }>(`/api/jobs/${id}/tailor`)
      .then((r) => setTailor(r.tailor))
      .catch(() => setTailor(null))
      .finally(() => setLoading(false));
  }, [id]);

  async function generate() {
    if (!ai) return;
    setError("");
    setGenerating(true);
    try {
      const r = await api<{ tailor: TailorResult }>(`/api/jobs/${id}/tailor`, {
        method: "POST",
        headers: aiHeaders(ai),
      });
      setTailor(r.tailor);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Generation failed.");
    } finally {
      setGenerating(false);
    }
  }

  function printCv() { window.print(); }

  return (
    <>
      {/* Screen-only header */}
      <div className="print:hidden">
        <Link href={`/jobs/${id}`} className="text-sm text-neutral-500 underline">&larr; Back to job</Link>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Tailored documents</h1>
          <div className="flex gap-2">
            {tailor && (
              <button onClick={printCv} className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900">
                Export PDF
              </button>
            )}
            <button
              onClick={generate}
              disabled={!ai || generating}
              className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
            >
              {generating ? "Generating…" : tailor ? "Regenerate" : "Generate"}
            </button>
          </div>
        </div>
        {!ai && (
          <p className="mt-3 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Connect an AI provider first. <Link href="/settings" className="font-medium underline">AI settings</Link>
          </p>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        {loading && <p className="mt-6 text-sm text-neutral-500">Loading…</p>}
        {!loading && !tailor && !generating && (
          <p className="mt-6 text-sm text-neutral-500">No documents generated yet. Click Generate to create a tailored CV summary and cover letter for this job.</p>
        )}
      </div>

      {/* Printable document */}
      {tailor && (
        <div ref={printRef} className="mt-8 space-y-10 print:mt-0">
          {/* CV section */}
          <section>
            <h2 className="border-b border-neutral-200 pb-2 text-xl font-semibold print:border-black">Tailored CV</h2>

            <div className="mt-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500 print:text-black">Professional Summary</h3>
              <p className="mt-2 leading-relaxed">{tailor.tailoredCv.summary}</p>
            </div>

            {tailor.tailoredCv.experienceHighlights.length > 0 && (
              <div className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500 print:text-black">Experience Highlights</h3>
                {tailor.tailoredCv.experienceHighlights.map((exp, i) => (
                  <div key={i} className="mt-4">
                    <p className="font-medium">{exp.role} <span className="text-neutral-500">· {exp.company}</span></p>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                      {exp.bullets.map((b, j) => <li key={j}>{b}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500 print:text-black">Skills to Highlight</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {tailor.tailoredCv.skillsToEmphasise.map((s) => (
                    <span key={s} className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs text-emerald-800 print:border print:border-black print:bg-transparent print:text-black">{s}</span>
                  ))}
                </div>
              </div>
              {tailor.tailoredCv.skillsToDeemphasise.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-neutral-500 print:text-black">De-emphasise</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tailor.tailoredCv.skillsToDeemphasise.map((s) => (
                      <span key={s} className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs text-neutral-500 line-through print:border print:border-neutral-400 print:bg-transparent">{s}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {tailor.tailoredCv.keywordsAdded.length > 0 && (
              <div className="mt-4 print:hidden">
                <p className="text-xs text-neutral-500">
                  <span className="font-medium">Keywords woven in:</span>{" "}
                  {tailor.tailoredCv.keywordsAdded.join(", ")}
                </p>
              </div>
            )}

            <details className="mt-4 print:hidden">
              <summary className="cursor-pointer text-sm text-neutral-500 hover:text-neutral-700">Tailoring notes</summary>
              <p className="mt-2 text-sm text-neutral-600">{tailor.tailoredCv.tailoringNotes}</p>
            </details>
          </section>

          {/* Cover letter section */}
          <section className="print:break-before-page">
            <h2 className="border-b border-neutral-200 pb-2 text-xl font-semibold print:border-black">Cover Letter</h2>
            <p className="mt-3 text-sm text-neutral-500 print:hidden">
              Subject: <span className="font-medium text-neutral-900">{tailor.coverLetter.subject}</span>
            </p>
            <div className="mt-4 whitespace-pre-wrap leading-relaxed">{tailor.coverLetter.body}</div>
            <details className="mt-4 print:hidden">
              <summary className="cursor-pointer text-sm text-neutral-500 hover:text-neutral-700">Tone notes</summary>
              <p className="mt-2 text-sm text-neutral-600">{tailor.coverLetter.toneNotes}</p>
            </details>
          </section>
        </div>
      )}

      {/* Print stylesheet injected via style tag */}
      <style>{`
        @media print {
          body { font-size: 11pt; color: #000; }
          .print\\:hidden { display: none !important; }
          .print\\:break-before-page { break-before: page; }
          a[href]::after { content: none; }
        }
      `}</style>
    </>
  );
}
