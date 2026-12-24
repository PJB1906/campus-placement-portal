/**
 * The frame of a role area: who is logged in, the role's menu, and the page. It stays in place while the visitor moves
 * between the pages of the area. It checks nothing: every page asks for the role itself (requireActor).
 */
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { logOut } from "@/app/actions/login";
import { AreaMenu, AreaNav } from "@/components/area-nav";
import { Brand } from "@/components/brand";
import { QUIET } from "@/components/button-style";
import { Icon } from "@/components/icons";
import type { Role } from "@/generated/prisma/enums";
import { getActor } from "@/lib/auth/actor";
import { LOGIN } from "@/lib/auth/routes";
import { ROLE_LABEL } from "@/lib/roles";

export function AreaShell({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <header className="border-b border-border bg-card lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="lg:sticky lg:top-0 lg:max-h-dvh lg:overflow-y-auto">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-3 sm:px-8 sm:pb-1 lg:flex-col lg:items-stretch lg:gap-4 lg:p-4">
            <Brand compact />
            <Suspense fallback={<Identity role={role} name={null} />}>
              <LoggedIn role={role} />
            </Suspense>
          </div>
          {/* Reads the address, which Next doesn't know in advance for a page with an id in it. */}
          <Suspense fallback={<AreaMenu role={role} pathname={null} />}>
            <AreaNav role={role} />
          </Suspense>
        </div>
      </header>
      <main
        id="content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl min-w-0 flex-1 flex-col gap-8 px-4 py-6 sm:px-8 sm:py-10"
      >
        {children}
      </main>
    </div>
  );
}

/** Beside the menu there is room for the three in one row, but only without their icons. */
const ACCOUNT_LINK = `${QUIET} whitespace-nowrap lg:px-2`;

async function LoggedIn({ role }: { role: Role }) {
  const actor = await getActor();
  // The page sends any other visitor away.
  return actor?.role === role ? <Identity role={role} name={actor.fullName} /> : null;
}

/** Who is logged in, and the ways out. Until the name is known it only keeps their place, so nothing moves later. */
function Identity({ role, name }: { role: Role; name: string | null }) {
  const place = name === null ? "invisible" : "";
  return (
    <>
      <p
        data-testid={name === null ? undefined : "logged-in-as"}
        // At least 10rem beside the logo; where that doesn't fit, the links move to a line of their own.
        className={`min-w-0 grow basis-40 text-sm lg:flex-none lg:rounded-lg lg:bg-subtle lg:px-3 lg:py-2 ${place}`}
      >
        <span className="text-muted">
          Logged in as {ROLE_LABEL[role]}
          <span className="sr-only">: </span>
        </span>
        <strong className="block text-base font-semibold">{name ?? "\u00a0"}</strong>
      </p>
      <div className={`-mx-3 flex flex-wrap text-sm lg:-mx-1 lg:flex-nowrap lg:justify-between ${place}`}>
        <Link href={LOGIN} className={ACCOUNT_LINK}>
          <Icon name="swap" className="size-4 lg:hidden" />
          Switch role
        </Link>
        <Link href="/account" className={ACCOUNT_LINK}>
          <Icon name="user" className="size-4 lg:hidden" />
          Account
        </Link>
        <form action={logOut}>
          <button type="submit" className={ACCOUNT_LINK}>
            <Icon name="logout" className="size-4 lg:hidden" />
            Log out
          </button>
        </form>
      </div>
    </>
  );
}
