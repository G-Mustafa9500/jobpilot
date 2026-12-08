"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { aiHeaders, api, loadAiSettings, useHydrated } from "@/lib/ai/clientStore";
import type { TailorResult } from "@/lib/tailorSchema";

function TailorPageInner() {
  const hydrated = useHydrated();
  return <AppShell>{hydrated ? <Tailor /> : null}</AppShell>;
}

// ── print helpers ──────────────────────────────────────────────
const PRINT_CSS = `
  body { font-family: Georgia, serif; font-size: 11pt; color: #000; margin: 2cm; line-height: 1.6; }
  h1 { font-size: 16pt; margin: 0 0 4pt; }
  h2 { font-size: 13pt; border-bottom: 1px solid #000; padding-bottom: 4pt; margin: 18pt 0 8pt; }
  h3 { font-size: 10pt; text-transform: uppercase; letter-spacing: .05em; color: #555; margin: 12pt 0 4pt; }
  ul { margin: 4pt 0 0 18pt; padding: 0; }
  li { margin-bottom: 3pt; }
  .chips { display: flex; flex-wrap: wrap; gap: 6pt; margin-top: 4pt; }
  .chip { border: 1px solid #333; border-radius: 99pt; padding: 1pt 7pt; font-size: 9pt; }
  .chip-strike { text-decoration: line-through; color: #999; border-color: #bbb; }
  .role { font-weight: bold; }
  .company { color: #555; }
`;

function printWindow(title: string, bodyHtml: string) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title><style>${PRINT_CSS}</style></head><body>${bodyHtml}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); w.close(); }, 400);
}

function cvHtml(t: TailorResult["tailoredCv"], jobTitle: string): string {
  const expRows = t.experienceHighlights
    .map(
      (e) =>
        `<div style="margin-top:12pt"><p><span class="role">${e.role}</span> <span class="company">· ${e.company}</span></p><ul>${e.bullets.map((b) => `<li>${b}</li>`).join("")}</ul></div>`
    )
    .join("");

  const emphasise = t.skillsToEmphasise.map((s) => `<span class="chip">${s}</span>`).join("");
  const deemph = t.skillsToDeemphasise.map((s) => `<span class="chip chip-strike">${s}</span>`).join("");

  return `
    <h1>Tailored CV</h1>
    <p style="font-size:9pt;color:#777;margin:0 0 16pt">${jobTitle}</p>
    <h2>Professional Summary</h2>
    <p>${t.summary}</p>
    ${expRows ? `<h2>Experience Highlights</h2>${expRows}` : ""}
    <h2>Skills</h2>
    <h3>Highlight</h3><div class="chips">${emphasise}</div>
    ${deemph ? `<h3>De-emphasise</h3><div class="chips">${deemph}</div>` : ""}
  `;
}

function coverHtml(c: TailorResult["coverLetter"], jobTitle: string): string {
  const escaped = c.body.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const withBreaks = escaped.replace(/\n/g, "<br>");
  return `
    <h1>Cover Letter</h1>
    <p style="font-size:9pt;color:#777;margin:0 0 4pt">${jobTitle}</p>
    <p style="font-size:9pt;color:#555;margin:0 0 20pt"><strong>Subject:</strong> ${c.subject}</p>
    <div>${withBreaks}</div>
  `;
}

// ── main component ─────────────────────────────────────────────
function Tailor() {
  const { id } = useParams<{ id: string }>();
  const [ai] = useState(loadAiSettings);
  const [tailor, setTailor] = useState<TailorResult | null>(null);
  const [jobTitle, setJobTitle] = useState("");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      api<{ tailor: TailorResult | null }>(`/api/jobs/${id}/tailor`),
      api<{ job: { title: string } }>(`/api/jobs/${id}`),
    ])
      .then(([t, j]) => { setTailor(t.tailor); setJobTitle(j.job.title); })
      .catch(() => undefined)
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

  const btn = "rounded-md border border-neutral-300 px-4 py-2 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900";

  return (
    <>
      <Link href={`/jobs/${id}`} className="text-sm text-neutral-500 underline">&larr; Back to job</Link>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Tailored documents</h1>
        <div className="flex flex-wrap gap-2">
          {tailor && (
            <>
              <button onClick={() => printWindow(`CV — ${jobTitle}`, cvHtml(tailor.tailoredCv, jobTitle))} className={btn}>
                Export CV
              </button>
              <button onClick={() => printWindow(`Cover Letter — ${jobTitle}`, coverHtml(tailor.coverLetter, jobTitle))} className={btn}>
                Export Cover Letter
              </button>
            </>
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
        <p className="mt-6 text-sm text-neutral-500">No documents yet. Click Generate to create a tailored CV and cover letter for this job.</p>
      )}

      {tailor && (
        <div className="mt-8 space-y-10">
          {/* CV */}
          <section>
            <h2 className="border-b border-neutral-200 pb-2 text-xl font-semibold">Tailored CV</h2>

            <div className="mt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Professional Summary</h3>
              <p className="mt-2 leading-relaxed">{tailor.tailoredCv.summary}</p>
            </div>

            {tailor.tailoredCv.experienceHighlights.length > 0 && (
              <div className="mt-6">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Experience Highlights</h3>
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
                <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Skills to Highlight</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {tailor.tailoredCv.skillsToEmphasise.map((s) => (
                    <span key={s} className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs text-emerald-800">{s}</span>
                  ))}
                </div>
              </div>
              {tailor.tailoredCv.skillsToDeemphasise.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">De-emphasise</h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {tailor.tailoredCv.skillsToDeemphasise.map((s) => (
                      <span key={s} className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs text-neutral-400 line-through">{s}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {tailor.tailoredCv.keywordsAdded.length > 0 && (
              <p className="mt-4 text-xs text-neutral-500">
                <span className="font-medium">Keywords added:</span> {tailor.tailoredCv.keywordsAdded.join(", ")}
              </p>
            )}

            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-neutral-400 hover:text-neutral-600">Tailoring notes</summary>
              <p className="mt-2 text-sm text-neutral-500">{tailor.tailoredCv.tailoringNotes}</p>
            </details>
          </section>

          {/* Cover Letter */}
          <section>
            <h2 className="border-b border-neutral-200 pb-2 text-xl font-semibold">Cover Letter</h2>
            <p className="mt-3 text-sm text-neutral-500">
              Subject: <span className="font-medium text-neutral-900 dark:text-neutral-100">{tailor.coverLetter.subject}</span>
            </p>
            <div className="mt-4 whitespace-pre-wrap leading-relaxed">{tailor.coverLetter.body}</div>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-neutral-400 hover:text-neutral-600">Tone notes</summary>
              <p className="mt-2 text-sm text-neutral-500">{tailor.coverLetter.toneNotes}</p>
            </details>
          </section>
        </div>
      )}
    </>
  );
}

export default function TailorPage() {
  return <Suspense><TailorPageInner /></Suspense>;
}
