"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { aiHeaders, api, loadAiSettings, useHydrated } from "@/lib/ai/clientStore";
import { MAX_CV_CHARS, type StructuredProfile } from "@/lib/profileSchema";

const input = "mt-1 w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm dark:border-neutral-700";

export default function ProfilePage() {
  const hydrated = useHydrated();
  return <AppShell>{hydrated ? <ProfileEditor /> : null}</AppShell>;
}

function ProfileEditor() {
  const [ai] = useState(loadAiSettings);
  const [rawCv, setRawCv] = useState("");
  const [profile, setProfile] = useState<StructuredProfile | null>(null);
  const [busy, setBusy] = useState<"" | "parse" | "save">("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    api<{ profile: { rawCv: string; structured: StructuredProfile } | null }>("/api/profile")
      .then((r) => {
        if (r.profile) {
          setRawCv(r.profile.rawCv);
          setProfile(r.profile.structured);
        }
      })
      .catch(() => undefined);
  }, []);

  async function analyze() {
    if (!ai) return;
    setMsg(null);
    setBusy("parse");
    try {
      const r = await api<{ structured: StructuredProfile }>("/api/profile/parse", {
        method: "POST",
        headers: aiHeaders(ai),
        body: JSON.stringify({ cv: rawCv }),
      });
      setProfile(r.structured);
      setMsg({ kind: "ok", text: "Done. Please review the details below, fix anything that is wrong, then save." });
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "Analysis failed." });
    } finally {
      setBusy("");
    }
  }

  async function save() {
    if (!profile) return;
    setMsg(null);
    setBusy("save");
    try {
      await api("/api/profile", { method: "PUT", body: JSON.stringify({ rawCv, structured: profile }) });
      setMsg({ kind: "ok", text: "Profile saved." });
    } catch (err) {
      setMsg({ kind: "error", text: err instanceof Error ? err.message : "Could not save your profile." });
    } finally {
      setBusy("");
    }
  }

  const patch = (p: Partial<StructuredProfile>) => setProfile((cur) => (cur ? { ...cur, ...p } : cur));

  return (
    <>
      <h1 className="text-2xl font-semibold">Your profile</h1>
      <p className="mt-1 max-w-2xl text-sm text-neutral-500">
        Paste your CV as plain text. JobPilot only ever uses facts from this profile, so the more complete it is, the better
        your applications will be.
      </p>

      {!ai && (
        <p className="mt-4 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Connect an AI provider first so JobPilot can read your CV.{" "}
          <Link href="/settings" className="font-medium underline">Go to AI settings</Link>
        </p>
      )}

      <label className="mt-6 block text-sm font-medium">
        CV text
        <textarea
          value={rawCv}
          onChange={(e) => setRawCv(e.target.value)}
          rows={12}
          maxLength={MAX_CV_CHARS}
          placeholder="Paste your CV here..."
          className={`${input} font-mono`}
        />
      </label>
      <button
        onClick={analyze}
        disabled={!ai || busy !== "" || rawCv.trim().length < 50}
        className="mt-3 rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-white dark:text-black"
      >
        {busy === "parse" ? "Analyzing..." : "Analyze with AI"}
      </button>

      {msg && (
        <p role="status" className={`mt-4 text-sm ${msg.kind === "ok" ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>
      )}

      {profile && (
        <section className="mt-8 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium">Full name
              <input className={input} value={profile.fullName} onChange={(e) => patch({ fullName: e.target.value })} />
            </label>
            <label className="text-sm font-medium">Headline
              <input className={input} value={profile.headline} onChange={(e) => patch({ headline: e.target.value })} />
            </label>
          </div>
          <label className="block text-sm font-medium">Summary
            <textarea rows={4} className={input} value={profile.summary} onChange={(e) => patch({ summary: e.target.value })} />
          </label>
          <label className="block text-sm font-medium">Skills (comma separated)
            <input
              className={input}
              value={profile.skills.join(", ")}
              onChange={(e) => patch({ skills: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
            />
          </label>

          <div>
            <h2 className="text-lg font-semibold">Experience</h2>
            <div className="mt-3 space-y-4">
              {profile.experience.map((job, i) => (
                <div key={i} className="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm font-medium">Title
                      <input className={input} value={job.title} onChange={(e) => patch({ experience: profile.experience.map((j, k) => (k === i ? { ...j, title: e.target.value } : j)) })} />
                    </label>
                    <label className="text-sm font-medium">Company
                      <input className={input} value={job.company} onChange={(e) => patch({ experience: profile.experience.map((j, k) => (k === i ? { ...j, company: e.target.value } : j)) })} />
                    </label>
                  </div>
                  <p className="mt-2 text-xs text-neutral-500">{[job.start, job.end].filter(Boolean).join(" - ")}</p>
                  <label className="mt-2 block text-sm font-medium">Achievements (one per line)
                    <textarea
                      rows={4}
                      className={input}
                      value={job.bullets.join("\n")}
                      onChange={(e) => patch({ experience: profile.experience.map((j, k) => (k === i ? { ...j, bullets: e.target.value.split("\n").filter((l) => l.trim()) } : j)) })}
                    />
                  </label>
                </div>
              ))}
              {profile.experience.length === 0 && <p className="text-sm text-neutral-500">No experience was found in your CV.</p>}
            </div>
          </div>

          <div>
            <h2 className="text-lg font-semibold">Education</h2>
            <ul className="mt-2 space-y-1 text-sm">
              {profile.education.map((ed, i) => (
                <li key={i}>{[ed.degree, ed.institution, [ed.start, ed.end].filter(Boolean).join(" - ")].filter(Boolean).join(", ")}</li>
              ))}
              {profile.education.length === 0 && <li className="text-neutral-500">No education was found in your CV.</li>}
            </ul>
          </div>

          <button
            onClick={save}
            disabled={busy !== ""}
            className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {busy === "save" ? "Saving..." : "Save profile"}
          </button>
        </section>
      )}
    </>
  );
}
