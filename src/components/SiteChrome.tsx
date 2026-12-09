import Link from "next/link";

export const DOWNLOAD_URL =
  "https://github.com/G-Mustafa9500/jobpilot/releases/latest/download/JobPilot-portable.zip";

const LINKS = [
  { href: "/about", label: "About" },
  { href: "/download", label: "Download" },
  { href: "/privacy", label: "Privacy" },
];

export function SiteNav() {
  return (
    <nav className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-4">
      <Link href="/" className="text-lg font-bold tracking-tight">JobPilot</Link>
      <div className="flex items-center gap-1 sm:gap-3">
        {LINKS.filter((l) => l.href !== "/download").map((l) => (
          <Link key={l.href} href={l.href} className="rounded-md px-3 py-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white">
            {l.label}
          </Link>
        ))}
        <Link href="/download" className="rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-neutral-700 dark:bg-white dark:text-black dark:hover:bg-neutral-200">
          Download
        </Link>
      </div>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-neutral-200 py-6 text-center text-xs text-neutral-400 dark:border-neutral-800">
      <div className="mb-2 flex justify-center gap-4">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="hover:text-neutral-600 dark:hover:text-neutral-200">{l.label}</Link>
        ))}
      </div>
      JobPilot is open source. Built with Electron, Next.js and your AI provider of choice.
    </footer>
  );
}

export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-white dark:bg-neutral-950">
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 pb-20 pt-12">{children}</main>
      <SiteFooter />
    </div>
  );
}
