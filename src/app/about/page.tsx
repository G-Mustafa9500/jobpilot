import type { Metadata } from "next";
import { PageShell } from "@/components/SiteChrome";

export const metadata: Metadata = {
  title: "About | JobPilot",
  description: "What JobPilot is, how it works, and why it runs on your own computer.",
};

export default function AboutPage() {
  return (
    <PageShell>
      <h1 className="text-4xl font-extrabold tracking-tight">About JobPilot</h1>
      <p className="mt-6 text-lg text-neutral-600 dark:text-neutral-400">
        JobPilot is a desktop app that finds jobs for you, scores how well each one fits your CV, and
        does it with your own AI account. This website only tells you about it and lets you download it.
        All the work happens in the app.
      </p>

      <h2 className="mt-10 text-xl font-semibold">How it works</h2>
      <ol className="mt-4 list-decimal space-y-3 pl-6 text-neutral-600 dark:text-neutral-400">
        <li>Install the desktop app and create your account inside it.</li>
        <li>Paste your CV once. Your AI key reads it and builds your profile.</li>
        <li>Press <strong>Let&apos;s Start</strong>. JobPilot asks you to sign in to LinkedIn, Indeed, Glassdoor and Bayt, in a normal window, and then searches them for the roles you listed.</li>
        <li>Each job gets an honest 0&ndash;100 fit score with strengths and gaps.</li>
      </ol>

      <h2 className="mt-10 text-xl font-semibold">Why a desktop app</h2>
      <p className="mt-3 text-neutral-600 dark:text-neutral-400">
        Job sites need you to be signed in, and they are careful about automated traffic. Running on
        your computer means you sign in yourself, in your own session, at a slow and human pace. Your
        site passwords never reach us.
      </p>

      <h2 className="mt-10 text-xl font-semibold">Bring your own AI key</h2>
      <p className="mt-3 text-neutral-600 dark:text-neutral-400">
        Use Anthropic Claude, OpenAI, OpenRouter or Google Gemini. Add as many keys as you like; when
        one reaches its limit, JobPilot moves to the next automatically.
      </p>

      <h2 className="mt-10 text-xl font-semibold">Plans</h2>
      <p className="mt-3 text-neutral-600 dark:text-neutral-400">
        The free plan includes 10 job finds per day. Auto-apply is not part of the free plan.
      </p>
    </PageShell>
  );
}
