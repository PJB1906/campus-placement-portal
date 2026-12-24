/** The frame of every page outside the role areas. Its header is the same for everyone, so it needs no session. */
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { BRAND_LINK } from "@/components/button-style";
import { LOGIN } from "@/lib/auth/routes";

export function SitePage({ children }: { children: ReactNode }) {
  return (
    <>
      {/* The focus ring's usual colour wouldn't show on the brand's. */}
      <header className="bg-brand text-on-brand [--ring:var(--on-brand)]">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 sm:px-8">
          <Brand />
          <nav aria-label="Site" className="flex flex-wrap gap-x-1 max-sm:-ml-3">
            <Link href="/benchmarks" className={BRAND_LINK}>
              Benchmarks
            </Link>
            <Link href={LOGIN} className={BRAND_LINK}>
              Log in
            </Link>
          </nav>
        </div>
      </header>
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 sm:px-8 sm:py-10"
      >
        {children}
      </main>
    </>
  );
}
