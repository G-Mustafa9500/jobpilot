"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import gsap from "gsap";
import { SiteFooter, SiteNav } from "@/components/SiteChrome";

const FEATURES = [
  {
    icon: "◎",
    title: "Honest Fit Score",
    desc: "Every job gets a 0–100 score against your own CV, with strengths, gaps and advice on how to close them.",
  },
  {
    icon: "✦",
    title: "One-click search",
    desc: "Press Let’s Start. JobPilot signs in through your own session and searches LinkedIn, Indeed, Glassdoor and Bayt for the roles you list.",
  },
  {
    icon: "⊞",
    title: "Your keys, auto-switching",
    desc: "Add one AI key or ten. When one hits its limit, JobPilot moves to the next one by itself.",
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
      <div className="jp-footer"><SiteNav /></div>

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
          A desktop app that finds jobs on the big job sites and scores how well each one fits your CV, using your own AI key.
        </p>

        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link href="/download" className="jp-cta rounded-md bg-neutral-900 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-neutral-700 dark:bg-white dark:text-black dark:hover:bg-neutral-200">
            Download for Windows
          </Link>
          <Link href="/about" className="jp-cta rounded-md border border-neutral-300 px-6 py-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900">
            How it works
          </Link>
        </div>

        <p className="jp-cta mt-4 text-xs text-neutral-400">Free plan: 10 job finds a day. Your AI keys never leave your computer.</p>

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
            Connect Anthropic Claude, OpenAI, OpenRouter, or Google Gemini. Your API keys stay on your computer — JobPilot never stores or logs them. Switch providers any time.
          </p>
        </div>
      </main>

      <div className="jp-footer"><SiteFooter /></div>
    </div>
  );
}
