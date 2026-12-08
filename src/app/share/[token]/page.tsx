"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { FitResult } from "@/lib/fitSchema";

type SharedJob = {
  title: string;
  company: string;
  url: string;
  description: string;
  fit: FitResult;
  createdAt: string;
};

const SCORE_COLOR = (s: number) =>
  s >= 80 ? "bg-emerald-900 text-emerald-300" :
  s >= 60 ? "bg-sky-900 text-sky-300" :
  s >= 40 ? "bg-amber-900 text-amber-300" :
            "bg-red-900 text-red-300";

function SharePageInner() {
  const { token } = useParams<{ token: string }>();
  const [job, setJob] = useState<SharedJob | null>(null);
  const [expiresAt, setExpiresAt] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`/api/share/${token}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) { setError(d.error); return; }
        setJob(d.job);
        setExpiresAt(new Date(d.expiresAt).toLocaleDateString());
      });
  }, [token]);

  function copy() {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (error) return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-white">
      <div className="text-center space-y-3">
        <p className="text-lg font-semibold">Link expired or not found</p>
        <p className="text-zinc-400 text-sm">Ask your friend to generate a new link.</p>
        <Link href="/" className="text-sky-400 underline text-sm">Go to JobPilot →</Link>
      </div>
    </div>
  );

  if (!job) return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-400 text-sm">
      Loading…
    </div>
  );

  const score = job.fit?.score ?? 0;

  return (
    <div className="min-h-screen bg-zinc-950 text-white">
      {/* Header */}
      <div className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between">
        <span className="font-bold text-lg tracking-tight">◎ JobPilot</span>
        <div className="flex items-center gap-3">
          <button onClick={copy} className="text-xs text-zinc-400 hover:text-white">
            {copied ? "✓ Copied!" : "Copy link"}
          </button>
          <a
            href={`/jobs/new?title=${encodeURIComponent(job.title)}&company=${encodeURIComponent(job.company)}&url=${encodeURIComponent(job.url ?? "")}&fromShare=${token}`}
            className="rounded-md bg-white text-black px-4 py-1.5 text-sm font-medium hover:bg-zinc-200"
          >
            Analyze this job →
          </a>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-6 py-10 space-y-8">
        {/* Job header */}
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-2xl font-bold">{job.title}</h1>
              <p className="text-zinc-400 mt-1">{job.company}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-sm font-semibold ${SCORE_COLOR(score)}`}>
              {score} fit score
            </span>
          </div>
          {job.url && (
            <a href={job.url} target="_blank" rel="noreferrer" className="text-sm text-sky-400 underline">
              View original posting ↗
            </a>
          )}
          <p className="text-xs text-zinc-600">Link expires {expiresAt}</p>
        </div>

        {/* Fit summary */}
        {job.fit?.summary && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-widest text-zinc-500">AI Fit Summary</h2>
            <p className="text-sm text-zinc-300 leading-relaxed">{job.fit.summary}</p>

            {(job.fit.strengths?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-medium text-emerald-400 mb-1">Strengths</p>
                <ul className="space-y-1">
                  {job.fit.strengths!.map((s, i) => <li key={i} className="text-xs text-zinc-400">✓ {s.point}</li>)}
                </ul>
              </div>
            )}
            {(job.fit.gaps?.length ?? 0) > 0 && (
              <div>
                <p className="text-xs font-medium text-amber-400 mb-1">Gaps</p>
                <ul className="space-y-1">
                  {job.fit.gaps!.map((g, i) => <li key={i} className="text-xs text-zinc-400">△ {g.requirement}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* CTA */}
        <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-6 text-center space-y-3">
          <p className="font-semibold text-lg">Want your own fit score?</p>
          <p className="text-sm text-zinc-400">
            Sign up for JobPilot — paste any job URL, get an AI fit score, tailored CV, cover letter, and auto-apply.
          </p>
          <a
            href={`/jobs/new?title=${encodeURIComponent(job.title)}&company=${encodeURIComponent(job.company)}&url=${encodeURIComponent(job.url ?? "")}&fromShare=${token}`}
            className="inline-block rounded-md bg-white text-black px-6 py-2.5 text-sm font-semibold hover:bg-zinc-200"
          >
            Analyze this job with JobPilot →
          </a>
        </div>

        {/* Description preview */}
        <details className="text-sm text-zinc-400">
          <summary className="cursor-pointer text-zinc-500 hover:text-white">Show job description</summary>
          <p className="mt-3 leading-relaxed whitespace-pre-line line-clamp-20">{job.description?.slice(0, 2000)}</p>
        </details>
      </div>
    </div>
  );
}

export default function SharePage() {
  return <Suspense><SharePageInner /></Suspense>;
}
