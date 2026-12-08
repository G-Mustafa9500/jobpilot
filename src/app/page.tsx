import Link from "next/link";

// Temporary home page. The full animated landing page is planned for the final phase.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-6 py-24">
      <h1 className="text-4xl font-bold tracking-tight">JobPilot</h1>
      <p className="text-lg text-neutral-600 dark:text-neutral-300">
        Tailored CVs and cover letters for every job you apply to, powered by your own AI account. Honest by design: it only
        uses facts from your profile.
      </p>
      <div className="flex gap-3">
        <Link href="/register" className="rounded-md bg-black px-5 py-2.5 text-sm font-medium text-white dark:bg-white dark:text-black">
          Get started
        </Link>
        <Link href="/login" className="rounded-md border border-neutral-300 px-5 py-2.5 text-sm font-medium dark:border-neutral-700">
          Sign in
        </Link>
      </div>
    </main>
  );
}
