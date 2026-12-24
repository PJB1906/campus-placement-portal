/**
 * The frame of a role area: the app's name, the role's menu, the visitor's sign with the menu behind it, and the page.
 * It stays in place while the visitor moves between the pages of the area. It checks nothing: every page asks for the
 * role itself (requireActor).
 *
 * On a narrow screen the name and the sign are a bar that stays at the top, and the role's menu comes below it. From
 * 1024px the name and the menu are a column beside the page, and the sign lies at the end of the bar with the page's
 * title (AreaHeader). `contents` takes a box out of the layout where only the other arrangement needs it.
 */
import { Suspense, type ReactNode } from "react";
import { AreaMenu, AreaNav } from "@/components/area-nav";
import { Brand } from "@/components/brand";
import { ProfileMenu } from "@/components/profile-menu";
import type { Role } from "@/generated/prisma/enums";
import { getActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listPersonas } from "@/lib/demo/world";

export function AreaShell({ role, children }: { role: Role; children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <div className="contents lg:block lg:w-64 lg:shrink-0 lg:border-r lg:border-border lg:bg-card">
        <div className="contents lg:sticky lg:top-0 lg:z-30 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
          {/* The focus ring's usual colour wouldn't show on the brand's. */}
          <header className="sticky top-0 z-30 flex min-h-16 shrink-0 items-center justify-between gap-4 bg-brand px-4 py-2 text-on-brand [--ring:var(--on-brand)] sm:px-8 lg:static lg:z-auto lg:justify-center lg:px-4 lg:pt-5 lg:pb-11">
            <Brand area />
            <div className="contents lg:pointer-events-none lg:fixed lg:top-0 lg:right-0 lg:left-64 lg:block lg:text-foreground lg:[--ring:var(--primary-strong)]">
              <div className="contents lg:page-width lg:flex lg:h-16 lg:items-center lg:justify-end">
                <div className="flex min-w-0 justify-end max-lg:@container max-lg:flex-1 lg:pointer-events-auto lg:-mr-2 lg:max-w-72">
                  <Suspense fallback={<div aria-hidden="true" className="size-10 rounded-full bg-primary-soft" />}>
                    <Profile role={role} />
                  </Suspense>
                </div>
              </div>
            </div>
          </header>
          {/* Its upper corners are round, so the brand's colour goes on behind them. */}
          <div className="border-b border-border bg-linear-to-b from-brand from-50% to-card to-50% lg:z-10 lg:-mt-6 lg:flex-1 lg:border-b-0 lg:bg-none">
            <div className="h-full rounded-t-2xl bg-card px-1 py-2 sm:px-5 lg:px-4 lg:pt-5 lg:pb-4">
              {/* Reads the address, which Next doesn't know in advance for a page with an id in it. */}
              <Suspense fallback={<AreaMenu role={role} pathname={null} />}>
                <AreaNav role={role} />
              </Suspense>
            </div>
          </div>
        </div>
      </div>
      {/* Every part of the page has the page's width. Only the bar with its title goes from edge to edge. */}
      <main id="content" tabIndex={-1} className="flex min-w-0 flex-1 flex-col gap-6 pt-6 pb-10 *:page-width lg:pt-0">
        {children}
      </main>
    </div>
  );
}

async function Profile({ role }: { role: Role }) {
  const actor = await getActor();
  // The page sends any other visitor away.
  if (actor?.role !== role) return null;
  const personas = await listPersonas(getPrisma(), actor.authUserId);
  const own = personas.find((p) => p.role === role);
  return (
    <ProfileMenu
      name={actor.fullName}
      role={role}
      place={own?.companyName ?? own?.collegeName ?? null}
      roles={personas.map((p) => p.role)}
    />
  );
}
