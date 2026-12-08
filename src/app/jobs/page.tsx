"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { ScoreBadge } from "@/components/ScoreBadge";
import { aiHeaders, api, loadAiSettings, useHydrated } from "@/lib/ai/clientStore";
import type { JobSearchResult } from "@/app/api/jobs/search/route";

type JobRow = { id: string; title: string; company: string; status: string; score: number; createdAt: string };
type Tab = "analyze" | "search";

const field = "mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700";

export default function JobsPage() {
  const hydrated = useHydrated();
  return <AppShell>{hydrated ? <Jobs /> : null}</AppShell>;
}

function Jobs() {
  const router = useRouter();
  const [ai] = useState(loadAiSettings);
  const [tab, setTab] = useState<Tab>("analyze");
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Analyze form state
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [extracting, setExtracting] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [remote, setRemote] = useState(false);
  const [searchResults, setSearchResults] = useState<JobSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    api<{ jobs: JobRow[] }>("/api/jobs")
      .then((r) => setJobs(r.jobs))
      .catch(() => setJobs([]));
  }, []);

  // Auto-extract when user pastes a URL
  async function handleUrlChange(val: string) {
    setUrl(val);
    if (!val.startsWith("http")) return;
    try { new URL(val); } catch { return; }
    setExtracting(true);
    try {
      const r = await api<{ job: { title: string; company: string; description: string } }>("/api/jobs/extract", {
        method: "POST",
        body: JSON.stringify({ url: val }),
      });
      if (r.job.title) setTitle(r.job.title);
      if (r.job.company) setCompany(r.job.company);
      if (r.job.description) setDescription(r.job.description);
    } catch { /* silent — user can fill manually */ }
    finally { setExtracting(false); }
  }

  async function analyze(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ai) return;
    setError("");
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/jobs/analyze", {
        method: "POST",
        headers: aiHeaders(ai),
        body: JSON.stringify({ title, company, url, description }),
      });
      router.push(`/jobs/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
      setBusy(false);
    }
  }

  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSearching(true);
    setSearchResults(null);
    try {
      const params = new URLSearchParams({ query: searchQuery, remote: String(remote) });
      const r = await api<{ results: JobSearchResult[] }>(`/api/jobs/search?${params}`);
      setSearchResults(r.results);
    } catch { setSearchResults([]); }
    finally { setSearching(false); }
  }

  async function analyzeFromSearch(result: JobSearchResult) {
    setTab("analyze");
    setUrl(result.url);
    setTitle(result.title);
    setCompany(result.company);
    setDescription("");
    // Auto-extract description from URL
    setExtracting(true);
    try {
      const r = await api<{ job: { description: string } }>("/api/jobs/extract", {
        method: "POST",
        body: JSON.stringify({ url: result.url }),
      });
      if (r.job.description) setDescription(r.job.description);
    } catch { /* user can paste manually */ }
    finally { setExtracting(false); }
  }

  const tabCls = (t: Tab) =>
    `px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === t ? "border-black text-black dark:border-white dark:text-white" : "border-transparent text-neutral-500 hover:text-neutral-700"}`;

  return (
    <>
      <h1 className="text-2xl font-semibold">Jobs</h1>

      {/* Tabs */}
      <div className="mt-4 flex border-b border-neutral-200 dark:border-neutral-800">
        <button className={tabCls("analyze")} onClick={() => setTab("analyze")}>Analyze a job</button>
        <button className={tabCls("search")} onClick={() => setTab("search")}>Find jobs</button>
      </div>

      {/* ── Analyze tab ── */}
      {tab === "analyze" && (
        <>
          {!ai && (
            <p className="mt-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Connect an AI provider first.{" "}
              <Link href="/settings" className="font-medium underline">AI settings</Link>
            </p>
          )}
          <form onSubmit={analyze} className="mt-5 space-y-4 rounded-lg border border-neutral-200 p-5 dark:border-neutral-800">
            <div>
              <label className="block text-sm font-medium">
                Job link
                <div className="relative mt-1">
                  <input
                    value={url}
                    onChange={(e) => handleUrlChange(e.target.value)}
                    type="url"
                    maxLength={500}
                    placeholder="https://company.com/careers/job-title — paste URL to auto-fill"
                    className={`${field} mt-0 pr-24`}
                  />
                  {extracting && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400 animate-pulse">
                      Extracting…
                    </span>
                  )}
                </div>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Job title
                <input value={title} onChange={(e) => setTitle(e.target.value)} name="title" maxLength={200} className={field} />
              </label>
              <label className="text-sm font-medium">Company
                <input value={company} onChange={(e) => setCompany(e.target.value)} name="company" maxLength={200} className={field} />
              </label>
            </div>

            <label className="block text-sm font-medium">Job description
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                minLength={100}
                maxLength={20000}
                rows={extracting ? 3 : 10}
                placeholder={extracting ? "Extracting from URL…" : "Paste the full job description here, or paste a URL above to auto-fill"}
                className={`${field} font-mono`}
              />
            </label>

            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}{" "}
                {error.includes("profile") && <Link href="/profile" className="font-medium underline">Open profile</Link>}
              </p>
            )}
            <button
              disabled={!ai || busy || extracting}
              className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
            >
              {busy ? "Analyzing…" : "Analyze fit"}
            </button>
          </form>
        </>
      )}

      {/* ── Search tab ── */}
      {tab === "search" && (
        <div className="mt-5">
          <form onSubmit={search} className="flex flex-wrap gap-3">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              required
              placeholder="Job title or keywords (e.g. React developer)"
              className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700"
            />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={remote} onChange={(e) => setRemote(e.target.checked)} />
              Remote only
            </label>
            <button
              disabled={searching}
              className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
            >
              {searching ? "Searching…" : "Search"}
            </button>
          </form>

          <p className="mt-2 text-xs text-neutral-400">
            Searches Remotive and Arbeitnow — remote &amp; international jobs, free, no account needed.
          </p>

          {searching && <p className="mt-6 text-sm text-neutral-500">Searching job boards…</p>}

          {searchResults?.length === 0 && (
            <p className="mt-6 text-sm text-neutral-500">No results found. Try different keywords.</p>
          )}

          {searchResults && searchResults.length > 0 && (
            <ul className="mt-4 divide-y divide-neutral-200 dark:divide-neutral-800">
              {searchResults.map((r) => (
                <li key={r.id} className="py-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-medium">{r.title}</p>
                      <p className="mt-0.5 text-sm text-neutral-500">
                        {r.company}{r.location ? ` · ${r.location}` : ""}
                        <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-xs dark:bg-neutral-800">{r.source}</span>
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <a href={r.url} target="_blank" rel="noreferrer" className="text-sm text-neutral-500 underline">View</a>
                      <button
                        onClick={() => analyzeFromSearch(r)}
                        disabled={!ai}
                        className="rounded-md bg-black px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
                      >
                        Analyze fit
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Saved jobs list */}
      <h2 className="mt-10 text-lg font-semibold">Your jobs</h2>
      {jobs === null && <p className="mt-2 text-sm text-neutral-500">Loading…</p>}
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
