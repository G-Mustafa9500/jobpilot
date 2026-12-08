"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { ScoreBadge } from "@/components/ScoreBadge";
import { aiHeaders, api, loadAiSettings, useHydrated } from "@/lib/ai/clientStore";

type JobRow = { id: string; title: string; company: string; status: string; score: number; createdAt: string };

const field = "mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700";

export default function JobsPage() {
  const hydrated = useHydrated();
  return <AppShell>{hydrated ? <Jobs /> : null}</AppShell>;
}

function Jobs() {
  const router = useRouter();
  const [ai] = useState(loadAiSettings);
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ jobs: JobRow[] }>("/api/jobs")
      .then((r) => setJobs(r.jobs))
      .catch(() => setJobs([]));
  }, []);

  async function analyze(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ai) return;
    setError("");
    setBusy(true);
    const form = new FormData(e.currentTarget);
    try {
      const r = await api<{ id: string }>("/api/jobs/analyze", {
        method: "POST",
        headers: aiHeaders(ai),
        body: JSON.stringify({
          title: form.get("title"),
          company: form.get("company"),
          url: form.get("url"),
          description: form.get("description"),
        }),
      });
      router.push(`/jobs/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Jobs</h1>
      <p className="mt-1 max-w-2xl text-sm text-neutral-500">
        Paste a job posting to see how well you fit, what is missing, and how honest advice can close the gap.
      </p>

      {!ai && (
        <p className="mt-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Connect an AI provider first.{" "}
          <Link href="/settings" className="font-medium underline">Go to AI settings</Link>
        </p>
      )}

      <form onSubmit={analyze} className="mt-6 space-y-4 rounded-lg border border-neutral-200 p-5 dark:border-neutral-800">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="text-sm font-medium">Job title (optional)
            <input name="title" maxLength={200} className={field} />
          </label>
          <label className="text-sm font-medium">Company (optional)
            <input name="company" maxLength={200} className={field} />
          </label>
          <label className="text-sm font-medium">Job link (optional)
            <input name="url" type="url" maxLength={500} placeholder="https://" className={field} />
          </label>
        </div>
        <label className="block text-sm font-medium">Job description
          <textarea name="description" required minLength={100} maxLength={20000} rows={10} placeholder="Paste the full job description here..." className={`${field} font-mono`} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}{" "}
            {error.includes("profile") && <Link href="/profile" className="font-medium underline">Open profile</Link>}
          </p>
        )}
        <button
          disabled={!ai || busy}
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
        >
          {busy ? "Analyzing..." : "Analyze fit"}
        </button>
      </form>

      <h2 className="mt-10 text-lg font-semibold">Your jobs</h2>
      {jobs === null && <p className="mt-2 text-sm text-neutral-500">Loading...</p>}
      {jobs?.length === 0 && <p className="mt-2 text-sm text-neutral-500">No jobs yet. Analyze your first posting above.</p>}
      <ul className="mt-3 divide-y divide-neutral-200 dark:divide-neutral-800">
        {jobs?.map((j) => (
          <li key={j.id}>
            <Link href={`/jobs/${j.id}`} className="flex items-center justify-between gap-4 py-3 hover:opacity-80">
              <span>
                <span className="block font-medium">{j.title}</span>
                <span className="block text-sm text-neutral-500">
                  {[j.company, new Date(j.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })].filter(Boolean).join(" · ")}
                </span>
              </span>
              <ScoreBadge score={j.score} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
