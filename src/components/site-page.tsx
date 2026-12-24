/** The frame of every page outside the role areas. Its header is the same for everyone, so it needs no session. */
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { QUIET } from "@/components/button-style";
import { LOGIN } from "@/lib/auth/routes";

export function SitePage({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 sm:px-8">
          <Brand />
          <nav aria-label="Site" className="flex flex-wrap gap-x-1 max-sm:-ml-3">
            <Link href="/benchmarks" className={QUIET}>
              Benchmarks
            </Link>
            <Link href={LOGIN} className={QUIET}>
              Log in
            </Link>
          </nav>
        </div>
      </header>
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-8 sm:px-8 sm:py-12"
      >
        {children}
      </main>
    </>
  );
}
