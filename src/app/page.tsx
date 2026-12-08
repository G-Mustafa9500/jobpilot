"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import gsap from "gsap";

const FEATURES = [
  {
    icon: "◎",
    title: "Fit Score",
    desc: "Paste any job posting. Get an honest 0–100 score, a list of strengths, gaps with advice on how to close them, and matched keywords.",
  },
  {
    icon: "✦",
    title: "Tailored CV & Cover Letter",
    desc: "Your profile, re-worded in the job's own language. No invented facts — only what you've actually done, presented at its best.",
  },
  {
    icon: "⊞",
    title: "Kanban Tracker",
    desc: "Drag cards from Saved → Applied → Interview → Offer. Every application in one place, with its score badge always visible.",
  },
];

export default function Home() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".jp-hero-word", {
        y: 40,
        opacity: 0,
        duration: 0.7,
        stagger: 0.08,
        ease: "power3.out",
      });
      gsap.from(".jp-sub", {
        y: 20,
        opacity: 0,
        duration: 0.6,
        delay: 0.5,
        ease: "power2.out",
      });
      gsap.from(".jp-cta", {
        y: 16,
        opacity: 0,
        duration: 0.5,
        delay: 0.75,
        stagger: 0.1,
        ease: "power2.out",
      });
      gsap.from(".jp-feature", {
        y: 32,
        opacity: 0,
        duration: 0.6,
        delay: 0.9,
        stagger: 0.12,
        ease: "power2.out",
      });
      gsap.from(".jp-footer", {
        opacity: 0,
        duration: 0.5,
        delay: 1.4,
      });
    }, root);
    return () => ctx.revert();
  }, []);

  return (
    <div ref={root} className="flex min-h-screen flex-col bg-white dark:bg-neutral-950">
      {/* Nav */}
      <nav className="jp-footer mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
        <span className="text-lg font-bold tracking-tight">JobPilot</span>
        <div className="flex gap-3">
          <Link href="/login" className="rounded-md px-4 py-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white">
            Sign in
          </Link>
          <Link href="/register" className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 dark:bg-white dark:text-black dark:hover:bg-neutral-200">
            Get started
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center px-6 pb-24 pt-20 text-center">
        <h1 className="text-5xl font-extrabold leading-tight tracking-tight sm:text-7xl" aria-label="Job applications, tailored to every role.">
          {"Job applications,".split(" ").map((word, i) => (
            <span key={i} className="jp-hero-word mr-[0.3em] inline-block">{word}</span>
          ))}
          <br />
          {"tailored to every role.".split(" ").map((word, i) => (
            <span key={i} className="jp-hero-word mr-[0.3em] inline-block text-neutral-400 dark:text-neutral-500">{word}</span>
          ))}
        </h1>

        <p className="jp-sub mt-8 max-w-xl text-lg text-neutral-500 dark:text-neutral-400">
          Bring your own AI key. JobPilot scores your fit, rewrites your CV, and writes your cover letter — using only facts from your own profile.
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/register" className="jp-cta rounded-md bg-neutral-900 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-neutral-700 dark:bg-white dark:text-black dark:hover:bg-neutral-200">
            Get started &mdash; it&apos;s free
          </Link>
          <Link href="/login" className="jp-cta rounded-md border border-neutral-300 px-6 py-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900">
            Sign in
          </Link>
        </div>

        <p className="jp-cta mt-4 text-xs text-neutral-400">No subscription. No data stored on our servers. Your key, your model.</p>

        {/* Feature cards */}
        <div className="mt-24 grid w-full gap-6 sm:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="jp-feature rounded-2xl border border-neutral-200 bg-neutral-50 p-6 text-left dark:border-neutral-800 dark:bg-neutral-900">
              <span className="text-2xl">{f.icon}</span>
              <h2 className="mt-3 text-base font-semibold">{f.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">{f.desc}</p>
            </div>
          ))}
        </div>

        {/* BYOK callout */}
        <div className="jp-feature mt-10 w-full rounded-2xl border border-dashed border-neutral-300 bg-transparent p-6 text-left dark:border-neutral-700">
          <p className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Bring Your Own Key (BYOK)</p>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Connect Anthropic Claude, OpenAI, OpenRouter, or Google Gemini. Your API key lives only in your browser — JobPilot never stores or logs it. Switch providers any time.
          </p>
        </div>
      </main>

      {/* Footer */}
      <footer className="jp-footer border-t border-neutral-200 py-6 text-center text-xs text-neutral-400 dark:border-neutral-800">
        JobPilot is open source. Built with Next.js, MongoDB, and your AI provider of choice.
      </footer>
    </div>
  );
}
