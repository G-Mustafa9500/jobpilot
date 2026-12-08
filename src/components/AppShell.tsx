"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/ai/clientStore";

/** Wraps signed-in pages: redirects to /login when there is no session, and renders the top bar. */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    api<{ user: { email: string } }>("/api/auth/me")
      .then((r) => setEmail(r.user.email))
      .catch(() => router.replace("/login"));
  }, [router]);

  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
  }

  if (!email) return <main className="flex flex-1 items-center justify-center text-sm text-neutral-500">Loading...</main>;

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-neutral-200 dark:border-neutral-800">
        <nav className="mx-auto flex max-w-4xl items-center gap-6 px-6 py-3 text-sm">
          <Link href="/profile" className="font-semibold">JobPilot</Link>
          <Link href="/profile" className="text-neutral-600 hover:underline dark:text-neutral-300">Profile</Link>
          <Link href="/jobs" className="text-neutral-600 hover:underline dark:text-neutral-300">Jobs</Link>
          <Link href="/tracker" className="text-neutral-600 hover:underline dark:text-neutral-300">Tracker</Link>
          <Link href="/settings" className="text-neutral-600 hover:underline dark:text-neutral-300">AI settings</Link>
          <span className="ml-auto hidden text-neutral-500 sm:inline">{email}</span>
          <button onClick={logout} className="underline">Sign out</button>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}
