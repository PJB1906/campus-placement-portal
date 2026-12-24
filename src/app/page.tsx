import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-8 sm:px-8 sm:py-12">
      <h1 className="text-2xl font-semibold sm:text-3xl">Campus Placement Portal</h1>
      <p className="text-zinc-600 dark:text-zinc-400">
        Portfolio demo. No real users. Each visitor&apos;s demo is private, and deleted after 30 days.
      </p>
      <Link href="/benchmarks" className="self-start underline">
        Benchmarks: real placement figures, with sources
      </Link>
      <Link
        href="/login"
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        Log in to the demo
      </Link>
      {/* The login pages read the session, so they arrive in parts that only appear with JavaScript. */}
      <noscript>
        <p>The demo needs JavaScript.</p>
      </noscript>
    </main>
  );
}
