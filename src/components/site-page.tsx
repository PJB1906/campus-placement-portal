/**
 * The frame of every page outside the role areas. `PublicPage` puts the visitor's own way into the demo in its header;
 * without that it is the same for everyone, and needs neither a session nor the server (the error page).
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/brand";
import { BRAND_LINK, TEXT_LINK } from "@/components/button-style";
import { Icon } from "@/components/icons";
import { ThemeChoice } from "@/components/theme-choice";
import { LOGIN } from "@/lib/auth/routes";
import { SITE_NAME, SOURCE_URL } from "@/lib/site";

export function LogInLink() {
  return (
    <Link href={LOGIN} className={BRAND_LINK}>
      Log in
    </Link>
  );
}

export function SitePage({ wayIn = <LogInLink />, children }: { wayIn?: ReactNode; children: ReactNode }) {
  return (
    <>
      {/* The focus ring's usual colour wouldn't show on the brand's. */}
      <header className="bg-brand text-on-brand [--ring:var(--on-brand)]">
        <div className="page-width flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
          <Brand />
          <nav aria-label="Site" className="flex flex-wrap gap-x-1 max-sm:-ml-3">
            <Link href="/benchmarks" className={BRAND_LINK}>
              Benchmarks
            </Link>
            {wayIn}
          </nav>
        </div>
      </header>
      {/* As in the role areas, every part has the page's width unless it asks for all of it. */}
      <main id="content" tabIndex={-1} className="flex flex-1 flex-col gap-8 py-6 *:page-width sm:py-10">
        {children}
      </main>
      <footer className="border-t border-border bg-card py-8">
        <div className="page-width flex flex-wrap justify-between gap-x-16 gap-y-6">
          <div className="flex max-w-md min-w-0 flex-col gap-2">
            <p className="font-semibold">{SITE_NAME}</p>
            <p className="text-sm text-muted">
              A portfolio project with no real users. The people, colleges and companies in a demo are made up by
              whoever tries it. The figures on the Benchmarks page are real, each with its source.
            </p>
          </div>
          <nav aria-label="More" className="flex flex-col items-start gap-1 text-sm">
            <Link href="/benchmarks" className={TEXT_LINK}>
              Real placement figures
            </Link>
            <Link href={LOGIN} className={TEXT_LINK}>
              Choose a role to log in to
            </Link>
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>
              Source code on GitHub<span className="sr-only"> (opens in a new tab)</span>
              <Icon name="external" className="ml-1 inline size-4" />
            </a>
          </nav>
          <div className="-mx-3 w-72 max-w-full">
            <ThemeChoice />
          </div>
        </div>
      </footer>
    </>
  );
}
