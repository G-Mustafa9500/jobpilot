import type { Metadata } from "next";
import { DOWNLOAD_URL, PageShell } from "@/components/SiteChrome";

export const metadata: Metadata = {
  title: "Download | JobPilot",
  description: "Download the JobPilot desktop app for Windows.",
};

export default function DownloadPage() {
  return (
    <PageShell>
      <h1 className="text-4xl font-extrabold tracking-tight">Download JobPilot</h1>
      <p className="mt-4 text-lg text-neutral-600 dark:text-neutral-400">
        The desktop app is where everything happens: account, CV, job search and scoring.
      </p>

      <div className="mt-8 rounded-2xl border border-neutral-200 bg-neutral-50 p-6 dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm font-semibold">Windows (portable .zip)</p>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">No installer. Unzip and run JobPilot.exe.</p>
        <a
          href={DOWNLOAD_URL}
          className="mt-4 inline-block rounded-md bg-neutral-900 px-6 py-3 text-sm font-semibold text-white hover:bg-neutral-700 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
        >
          Download for Windows
        </a>
        <p className="mt-3 text-xs text-neutral-400">macOS and Linux builds are not available yet.</p>
      </div>

      <h2 className="mt-10 text-xl font-semibold">Getting started</h2>
      <ol className="mt-4 list-decimal space-y-2 pl-6 text-neutral-600 dark:text-neutral-400">
        <li>Unzip the file and open <code className="rounded bg-neutral-100 px-1 dark:bg-neutral-800">JobPilot.exe</code>.</li>
        <li>In Settings, enter the server address, an email and a password, then click <strong>Create new account</strong>.</li>
        <li>Add your AI provider key in Settings.</li>
        <li>Paste your CV in <strong>My Profile</strong>.</li>
        <li>Go to Home and press <strong>Let&apos;s Start</strong>.</li>
      </ol>

      <h2 className="mt-10 text-xl font-semibold">Windows SmartScreen warning</h2>
      <p className="mt-3 text-neutral-600 dark:text-neutral-400">
        The app is not code-signed yet, so Windows may show &ldquo;Windows protected your PC&rdquo;. Right-click
        the zip, open Properties and tick <strong>Unblock</strong> before unzipping, or click
        <strong> More info &rarr; Run anyway</strong>. Only do this for a copy you downloaded from this page.
      </p>
    </PageShell>
  );
}
