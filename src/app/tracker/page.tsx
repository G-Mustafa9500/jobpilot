"use client";
import Link from "next/link";
import { useEffect, useState, type DragEvent } from "react";
import { AppShell } from "@/components/AppShell";
import { ScoreBadge } from "@/components/ScoreBadge";
import { api } from "@/lib/ai/clientStore";
import { JOB_STATUSES, type JobStatus } from "@/lib/jobStatus";

type JobRow = { id: string; title: string; company: string; status: JobStatus; score: number; createdAt: string };

const COLUMN_LABEL: Record<JobStatus, string> = {
  saved: "Saved",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
};

const COLUMN_COLOR: Record<JobStatus, string> = {
  saved: "border-t-neutral-400",
  applied: "border-t-sky-400",
  interview: "border-t-violet-400",
  offer: "border-t-emerald-400",
  rejected: "border-t-red-400",
};

export default function TrackerPage() {
  return (
    <AppShell>
      <Tracker />
    </AppShell>
  );
}

function Tracker() {
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<JobStatus | null>(null);

  useEffect(() => {
    api<{ jobs: JobRow[] }>("/api/jobs")
      .then((r) => setJobs(r.jobs))
      .catch(() => undefined);
  }, []);

  function onDragStart(e: DragEvent<HTMLDivElement>, id: string) {
    e.dataTransfer.setData("jobId", id);
    e.dataTransfer.effectAllowed = "move";
    setDragging(id);
  }

  function onDragEnd() {
    setDragging(null);
    setOver(null);
  }

  function onDragOver(e: DragEvent<HTMLDivElement>, col: JobStatus) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setOver(col);
  }

  function onDrop(e: DragEvent<HTMLDivElement>, col: JobStatus) {
    e.preventDefault();
    const id = e.dataTransfer.getData("jobId");
    if (!id) return;
    const prev = jobs.find((j) => j.id === id)?.status;
    if (!prev || prev === col) { setDragging(null); setOver(null); return; }

    // Optimistic update
    setJobs((all) => all.map((j) => j.id === id ? { ...j, status: col } : j));
    setDragging(null);
    setOver(null);

    api(`/api/jobs/${id}`, { method: "PATCH", body: JSON.stringify({ status: col }) })
      .catch(() => {
        // Revert on failure
        setJobs((all) => all.map((j) => j.id === id ? { ...j, status: prev } : j));
      });
  }

  const byStatus = (col: JobStatus) => jobs.filter((j) => j.status === col);

  return (
    <>
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Tracker</h1>
        <Link href="/jobs" className="text-sm text-neutral-500 underline">+ Add job</Link>
      </div>
      <p className="mt-1 text-sm text-neutral-500">Drag cards between columns to update your application status.</p>

      <div className="mt-6 flex gap-4 overflow-x-auto pb-4">
        {JOB_STATUSES.map((col) => (
          <div
            key={col}
            onDragOver={(e) => onDragOver(e, col)}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => onDrop(e, col)}
            className={[
              "flex w-56 shrink-0 flex-col rounded-lg border border-neutral-200 border-t-4 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900",
              COLUMN_COLOR[col],
              over === col ? "ring-2 ring-sky-400 ring-offset-1" : "",
            ].join(" ")}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-sm font-semibold">{COLUMN_LABEL[col]}</span>
              <span className="text-xs text-neutral-500">{byStatus(col).length}</span>
            </div>

            <ul className="flex flex-1 flex-col gap-2 p-2">
              {byStatus(col).map((job) => (
                <li key={job.id}>
                  <div
                    draggable
                    onDragStart={(e) => onDragStart(e, job.id)}
                    onDragEnd={onDragEnd}
                    className={[
                      "cursor-grab rounded-md border border-neutral-200 bg-white p-3 shadow-sm transition-opacity dark:border-neutral-700 dark:bg-neutral-800",
                      dragging === job.id ? "opacity-40" : "hover:shadow-md",
                    ].join(" ")}
                  >
                    <Link href={`/jobs/${job.id}`} onClick={(e) => e.stopPropagation()} className="block hover:underline">
                      <p className="line-clamp-2 text-sm font-medium leading-snug">{job.title || "Untitled"}</p>
                      {job.company && <p className="mt-0.5 text-xs text-neutral-500">{job.company}</p>}
                    </Link>
                    <div className="mt-2 flex items-center justify-between">
                      <ScoreBadge score={job.score} />
                      <span className="text-xs text-neutral-400">
                        {new Date(job.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </span>
                    </div>
                  </div>
                </li>
              ))}

              {byStatus(col).length === 0 && (
                <li className="flex h-16 items-center justify-center rounded-md border border-dashed border-neutral-300 text-xs text-neutral-400 dark:border-neutral-700">
                  Drop here
                </li>
              )}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}
