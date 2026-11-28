import Link from "next/link";
import { Suspense } from "react";
import { startDemo } from "@/app/actions/auth";
import { getViewer } from "@/lib/auth/viewer";

// The heading is static; the sign-in part reads the session cookie, so it streams in (Cache Components).
export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Campus Placement Portal</h1>
      <p className="text-zinc-600 dark:text-zinc-400">Portfolio demo. No real users.</p>
      <Link href="/benchmarks" className="self-start underline">
        Benchmarks: real placement figures, with sources
      </Link>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <DemoEntry searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function DemoEntry({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const [viewer, params] = await Promise.all([getViewer(), searchParams]);
  return (
    <>
      {params.error === "signin" && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          Could not start a demo account. Please try again in a minute.
        </p>
      )}
      {viewer ? (
        <Link href="/onboarding" className="underline">
          Continue your demo
        </Link>
      ) : (
        <form action={startDemo}>
          <button
            type="submit"
            className="rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:hover:bg-zinc-300 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Try the demo
          </button>
        </form>
      )}
    </>
  );
}
