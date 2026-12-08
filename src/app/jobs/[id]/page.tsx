"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ScoreBadge } from "@/components/ScoreBadge";
import { api } from "@/lib/ai/clientStore";
import type { FitResult } from "@/lib/fitSchema";

type Job = {
  id: string;
  title: string;
  company: string;
  url: string;
  description: string;
  fit: FitResult;
  warnings: string[];
  createdAt: string;
};

const chip = "rounded-full px-2.5 py-1 text-xs";

function JobDetailPageInner() {
  return (
    <AppShell>
      <JobDetail />
    </AppShell>
  );
}

function JobDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ job: Job }>(`/api/jobs/${id}`)
      .then((r) => setJob(r.job))
      .catch((e: Error) => setError(e.message));
  }, [id]);

  async function remove() {
    if (!window.confirm("Delete this job? This cannot be undone.")) return;
    await api(`/api/jobs/${id}`, { method: "DELETE" }).catch(() => undefined);
    router.replace("/jobs");
  }

  if (error) {
    return (
      <p className="text-sm text-red-600">
        {error} <Link href="/jobs" className="underline">Back to jobs</Link>
      </p>
    );
  }
  if (!job) return <p className="text-sm text-neutral-500">Loading...</p>;

  const { fit } = job;
  return (
    <>
      <Link href="/jobs" className="text-sm text-neutral-500 underline">&larr; All jobs</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{job.title}</h1>
          <p className="text-sm text-neutral-500">
            {job.company}
            {job.url && (
              <>
                {job.company && " · "}
                <a href={job.url} target="_blank" rel="noreferrer noopener" className="underline">View posting</a>
              </>
            )}
          </p>
        </div>
        <ScoreBadge score={fit.score} />
      </div>

      {job.warnings.length > 0 && (
        <ul className="mt-4 space-y-1 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {job.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}

      <p className="mt-5 max-w-3xl">{fit.summary}</p>

      <section className="mt-8 grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="text-lg font-semibold">Where you fit</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {fit.strengths.map((s, i) => (
              <li key={i}>
                <p className="font-medium">{s.point}</p>
                {s.evidence && <p className="text-neutral-500">{s.evidence}</p>}
              </li>
            ))}
            {fit.strengths.length === 0 && <li className="text-neutral-500">No clear strengths were found for this role.</li>}
          </ul>
        </div>
        <div>
          <h2 className="text-lg font-semibold">Gaps to be aware of</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {fit.gaps.map((g, i) => (
              <li key={i}>
                <p className="font-medium">
                  {g.requirement}{" "}
                  <span className={`${chip} ${g.severity === "critical" ? "bg-red-100 text-red-800" : "bg-neutral-100 text-neutral-700"}`}>
                    {g.severity === "critical" ? "Must-have" : "Nice-to-have"}
                  </span>
                </p>
                {g.advice && <p className="text-neutral-500">{g.advice}</p>}
              </li>
            ))}
            {fit.gaps.length === 0 && <li className="text-neutral-500">No significant gaps found.</li>}
          </ul>
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Keywords</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {fit.keywordsMatched.map((k) => <span key={`m-${k}`} className={`${chip} bg-emerald-100 text-emerald-800`}>{k}</span>)}
          {fit.keywordsMissing.map((k) => <span key={`x-${k}`} className={`${chip} bg-neutral-100 text-neutral-700 line-through decoration-neutral-400`}>{k}</span>)}
        </div>
        <p className="mt-2 text-xs text-neutral-500">Green: shown in your profile. Struck through: not shown in your profile.</p>
      </section>

      <details className="mt-8">
        <summary className="cursor-pointer text-sm font-medium">Job description</summary>
        <pre className="mt-3 whitespace-pre-wrap rounded-md bg-neutral-50 p-4 text-xs dark:bg-neutral-900">{job.description}</pre>
      </details>

      <div className="mt-8 flex items-center gap-6 flex-wrap">
        <Link
          href={`/jobs/${job.id}/tailor`}
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-black"
        >
          Tailor CV &amp; Cover Letter
        </Link>
        <Link
          href={`/jobs/${job.id}/apply`}
          className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Auto-Apply Engine
        </Link>
        <Link
          href={`/jobs/${job.id}/interview`}
          className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Interview Prep
        </Link>
        <ShareButton jobId={job.id} />
        <button onClick={remove} className="text-sm text-red-600 underline">Delete this job</button>
      </div>

      <GmailThreads jobId={job.id} />
    </>
  );
}

function ShareButton({ jobId }: { jobId: string }) {
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);

  async function generate() {
    setLoading(true);
    const r = await fetch(`/api/jobs/${jobId}/share`, { method: "POST" });
    const d = await r.json();
    if (d.token) {
      const url = `${window.location.origin}/share/${d.token}`;
      setLink(url);
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
    setLoading(false);
  }

  return (
    <button
      onClick={generate}
      disabled={loading}
      className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40"
    >
      {loading ? "Generating…" : copied ? "✓ Link copied!" : link ? "Copy share link" : "Share"}
    </button>
  );
}

type EmailMatch = {
  subject: string;
  from: string;
  date: string;
  snippet: string;
  detectedStatus: "interview" | "offer" | "rejected" | null;
};

function GmailThreads({ jobId }: { jobId: string }) {
  const [emails, setEmails] = useState<EmailMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(false);

  async function check() {
    setLoading(true);
    const r = await fetch(`/api/jobs/${jobId}/gmail`);
    if (r.ok) {
      const d = await r.json();
      setEmails(d.emails ?? []);
    }
    setLoading(false);
    setChecked(true);
  }

  const statusColor: Record<string, string> = {
    interview: "bg-sky-900 text-sky-300",
    offer:     "bg-emerald-900 text-emerald-300",
    rejected:  "bg-red-900 text-red-300",
  };

  return (
    <div className="mt-8 border-t border-neutral-200 dark:border-zinc-800 pt-6 space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-sm font-medium">Gmail Emails</span>
        <button
          onClick={check}
          disabled={loading}
          className="text-xs text-zinc-400 underline disabled:opacity-40"
        >
          {loading ? "Checking…" : checked ? "Refresh" : "Check inbox"}
        </button>
      </div>
      {checked && emails.length === 0 && (
        <p className="text-sm text-zinc-500">No emails found from this company. <Link href="/settings" className="underline">Connect Gmail</Link> if you haven&apos;t yet.</p>
      )}
      {emails.map((e, i) => (
        <div key={i} className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium text-white">{e.subject || "(no subject)"}</span>
            {e.detectedStatus && (
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor[e.detectedStatus]}`}>
                {e.detectedStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500">{e.from} · {e.date}</p>
          <p className="text-xs text-zinc-400 line-clamp-2">{e.snippet}</p>
        </div>
      ))}
    </div>
  );
}

export default function JobDetailPage() {
  return <Suspense><JobDetailPageInner /></Suspense>;
}
