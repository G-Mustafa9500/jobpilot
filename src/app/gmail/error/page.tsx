import type { Metadata } from "next";
import { PageShell } from "@/components/SiteChrome";

export const metadata: Metadata = { title: "Gmail connection failed | JobPilot", robots: { index: false } };

export default function Page() {
  return (
    <PageShell>
      <h1 className="text-3xl font-extrabold tracking-tight">Gmail connection failed</h1>
      <p className="mt-4 text-neutral-600 dark:text-neutral-400">Gmail could not be connected. Close this tab and try again.</p>
    </PageShell>
  );
}
