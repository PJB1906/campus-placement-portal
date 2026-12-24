/**
 * The frame of a role area: the app's name, the role's menu, who is logged in, and the page. It stays in place while
 * the visitor moves between the pages of the area. It checks nothing: every page asks for the role itself
 * (requireActor).
 */
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logOut } from "@/app/actions/login";
import { AreaMenu, AreaNav } from "@/components/area-nav";
import { Brand } from "@/components/brand";
import { Icon } from "@/components/icons";
import type { Role } from "@/generated/prisma/enums";
import { getActor } from "@/lib/auth/actor";
import { LOGIN } from "@/lib/auth/routes";
import { initials } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/roles";

export function AreaShell({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <div className="relative flex flex-1 flex-col lg:flex-row">
      <header className="border-b border-border bg-brand lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0 lg:bg-card">
        <div className="flex flex-col lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto">
          {/* The focus ring's usual colour wouldn't show on the brand's. */}
          <div className="flex min-h-16 shrink-0 items-center gap-4 px-4 py-2 text-on-brand [--ring:var(--on-brand)] sm:justify-between sm:px-8 lg:justify-center lg:bg-brand lg:px-4 lg:pt-5 lg:pb-11">
            <Brand area />
            <Suspense fallback={null}>
              <LoggedIn role={role} className="lg:hidden" />
            </Suspense>
          </div>
          <div className="flex flex-1 flex-wrap items-center justify-between gap-x-6 rounded-t-2xl bg-card px-1 py-2 sm:px-5 lg:-mt-6 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-6 lg:px-4 lg:pt-5 lg:pb-4">
            {/* Reads the address, which Next doesn't know in advance for a page with an id in it. */}
            <Suspense fallback={<AreaMenu role={role} pathname={null} />}>
              <AreaNav role={role} />
            </Suspense>
            <AccountLinks />
          </div>
        </div>
        {/* It lies over the end of the bar with the page's title (AreaHeader). */}
        <div className="pointer-events-none absolute top-0 right-0 left-64 z-10 max-lg:hidden">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-end px-8">
            <Suspense fallback={null}>
              <LoggedIn role={role} className="pointer-events-auto max-w-64" />
            </Suspense>
          </div>
        </div>
      </header>
      {/* Three columns: a margin, the page, and a margin. Only the bar with the page's title takes all three. */}
      <main
        id="content"
        tabIndex={-1}
        className="grid min-w-0 flex-1 grid-cols-[minmax(1rem,1fr)_minmax(0,76rem)_minmax(1rem,1fr)] content-start gap-y-6 pt-6 pb-10 *:col-start-2 sm:grid-cols-[minmax(2rem,1fr)_minmax(0,76rem)_minmax(2rem,1fr)] lg:pt-0"
      >
        {children}
      </main>
    </div>
  );
}

/** Who is logged in. It is there twice: above the menu on a narrow screen, and in the title's bar on a wide one. */
async function LoggedIn({ role, className }: { role: Role; className: string }) {
  const actor = await getActor();
  // The page sends any other visitor away.
  if (actor?.role !== role) return null;
  return (
    // The title's bar has room for two lines of a name. Pointing at it shows the rest of a longer one.
    <p data-testid="logged-in-as" title={actor.fullName} className={`flex min-w-0 items-center gap-3 ${className}`}>
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-strong max-lg:hidden"
      >
        {initials(actor.fullName)}
      </span>
      <span className="min-w-0">
        <span className="block text-sm lg:text-muted">
          Logged in as {ROLE_LABEL[role]}
          <span className="sr-only">: </span>
        </span>
        <strong className="block font-semibold lg:line-clamp-2 lg:text-sm">{actor.fullName}</strong>
      </span>
    </p>
  );
}

const ACCOUNT_LINK =
  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors duration-150 hover:bg-subtle hover:text-foreground active:bg-border lg:gap-3";

/** The ways to another role, to the account and out. Beside the page they stand at the foot of the menu. */
function AccountLinks() {
  return (
    <ul className="flex flex-wrap gap-x-1 lg:mt-auto lg:flex-col lg:gap-1 lg:border-t lg:border-border lg:pt-4">
      <li>
        <Link href={LOGIN} className={ACCOUNT_LINK}>
          <Icon name="swap" />
          Switch role
        </Link>
      </li>
      <li>
        <Link href="/account" className={ACCOUNT_LINK}>
          <Icon name="user" />
          Account
        </Link>
      </li>
      <li>
        <form action={logOut}>
          <button type="submit" className={ACCOUNT_LINK}>
            <Icon name="logout" />
            Log out
          </button>
        </form>
      </li>
    </ul>
  );
}
