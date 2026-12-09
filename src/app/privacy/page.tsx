import type { Metadata } from "next";
import { PageShell } from "@/components/SiteChrome";

export const metadata: Metadata = {
  title: "Privacy | JobPilot",
  description: "What JobPilot stores, what it never stores, and who can see it.",
};

export default function PrivacyPage() {
  return (
    <PageShell>
      <h1 className="text-4xl font-extrabold tracking-tight">Privacy</h1>

      <h2 className="mt-8 text-xl font-semibold">What we store</h2>
      <ul className="mt-3 list-disc space-y-2 pl-6 text-neutral-600 dark:text-neutral-400">
        <li>Your account email and a salted password hash.</li>
        <li>Your CV text and the profile built from it.</li>
        <li>The jobs you analyze, with their scores.</li>
        <li>If you connect Gmail, an encrypted access token.</li>
      </ul>

      <h2 className="mt-8 text-xl font-semibold">What we never store</h2>
      <ul className="mt-3 list-disc space-y-2 pl-6 text-neutral-600 dark:text-neutral-400">
        <li>Your AI provider keys. They stay on your computer and travel with each request only so the provider can answer it.</li>
        <li>Your LinkedIn, Indeed, Glassdoor or Bayt passwords. You sign in to those sites yourself, inside the app.</li>
      </ul>

      <h2 className="mt-8 text-xl font-semibold">Your AI provider</h2>
      <p className="mt-3 text-neutral-600 dark:text-neutral-400">
        Your CV and job text are sent to the AI provider you choose, under that provider&apos;s own
        terms. Choose a provider you are comfortable with.
      </p>

      <h2 className="mt-8 text-xl font-semibold">Sharing</h2>
      <p className="mt-3 text-neutral-600 dark:text-neutral-400">
        Nothing is public unless you create a share link for a job. Share links expire.
      </p>
    </PageShell>
  );
}
