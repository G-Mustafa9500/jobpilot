import type { Metadata } from "next";
import { PageShell } from "@/components/SiteChrome";

export const metadata: Metadata = { title: "Gmail connected | JobPilot", robots: { index: false } };

export default function Page() {
  return (
    <PageShell>
      <h1 className="text-3xl font-extrabold tracking-tight">Gmail connected</h1>
      <p className="mt-4 text-neutral-600 dark:text-neutral-400">Your Gmail account is connected. You can close this tab.</p>
    </PageShell>
  );
}
