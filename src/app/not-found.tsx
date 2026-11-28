import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-8 focus:outline-none sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Page not found</h1>
      <p>This page could not be found. It may not exist, or it may belong to someone else&apos;s demo.</p>
      <Link href="/" className="self-start underline">
        Go to the home page
      </Link>
    </main>
  );
}
