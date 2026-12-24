"use client";
/** Shown when a page fails while it is being drawn. It never shows the error's own text, which could hold details. */
import Link from "next/link";
import { BUTTON } from "@/components/button-style";
import { PageHeader } from "@/components/page-parts";
import { SitePage } from "@/components/site-page";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <SitePage>
      <PageHeader title="Something went wrong">
        The page couldn&apos;t be shown. Try again, or go back to the home page.
      </PageHeader>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={reset} className={BUTTON.primary}>
          Try again
        </button>
        <Link href="/" className={BUTTON.secondary}>
          Go to the home page
        </Link>
      </div>
    </SitePage>
  );
}
