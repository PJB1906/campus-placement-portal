import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BUTTON } from "@/components/button-style";
import { Icon, ROLE_ICON } from "@/components/icons";
import { NeedsJavaScript } from "@/components/needs-javascript";
import { Loading } from "@/components/loading";
import { Banner, CARD, PageHeader } from "@/components/page-parts";
import { ExistingLogin } from "@/components/role-login";
import { PublicPage } from "@/components/public-page";
import type { Role } from "@/generated/prisma/enums";
import { claimedRole } from "@/lib/auth/actor";
import { ROLE_LOGIN } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { listPersonas } from "@/lib/demo/world";
import { ROLE_ABOUT, ROLE_LABEL, ROLE_ORDER, ROLE_TITLE } from "@/lib/roles";

export const metadata: Metadata = { title: "Log in" };

/** Choosing a role to log in to (D25). A visitor who is logged in switches roles here. */
export default function LoginPage() {
  return (
    <PublicPage>
      <Banner className="rounded-2xl border border-border">
        <PageHeader title="Log in">
          Choose a role. No email or password is needed: your first login starts a private demo in this browser, and you
          play all three roles in it, one at a time. Other visitors never see it. It is deleted 30 days after you
          started it.
        </PageHeader>
      </Banner>
      <NeedsJavaScript />
      <Suspense fallback={<Loading shape="roles" />}>
        <Roles />
      </Suspense>
    </PublicPage>
  );
}

async function Roles() {
  const viewer = await getViewer();
  const personas = viewer ? await listPersonas(getPrisma(), viewer.authUserId) : [];
  // The cookie only claims a role, and it stays behind when a demo is deleted.
  const claimed = await claimedRole();
  const active = personas.some((p) => p.role === claimed) ? claimed : null;
  // The role to set up next stands out, and says why. The roles a visitor has are equal choices.
  const next = ROLE_ORDER.find((role) => !personas.some((p) => p.role === role));
  const mark = (role: Role) => {
    if (role === active) return "You are logged in";
    if (role === next) return personas.length === 0 ? "Start here" : "Set up next";
    return null;
  };
  return (
    <div className="in-turn grid gap-4 lg:grid-cols-3">
      {ROLE_ORDER.map((role) => {
        const persona = personas.find((p) => p.role === role);
        return (
          <section
            key={role}
            aria-label={ROLE_TITLE[role]}
            // Its one link or button covers the whole card, so a click anywhere on it counts. It must not shrink while it is
            // pressed, as others do: its cover would shrink to its own size, away from under the pointer.
            className={`${CARD} relative flex flex-col items-start gap-3 p-5 transition-[translate,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-control hover:shadow-lg sm:p-6 [&_:is(a,button)]:scale-none! [&_:is(a,button)]:after:absolute [&_:is(a,button)]:after:inset-0 [&_:is(a,button)]:after:rounded-xl`}
          >
            <div className="flex w-full items-center justify-between gap-3">
              <span className="flex size-12 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                <Icon name={ROLE_ICON[role]} className="size-6" />
              </span>
              {mark(role) && (
                <p className="rounded-full bg-primary-soft px-3 py-1 text-sm font-medium text-primary-strong">
                  {mark(role)}
                </p>
              )}
            </div>
            <h2 className="text-xl">{ROLE_TITLE[role]}</h2>
            <p className="flex-1 text-muted">{ROLE_ABOUT[role]}</p>
            {persona ? (
              <ExistingLogin persona={persona} active={active === role} tone="secondary" />
            ) : (
              <Link href={ROLE_LOGIN[role]} className={role === next ? BUTTON.primary : BUTTON.secondary}>
                Log in as {ROLE_LABEL[role]}
              </Link>
            )}
          </section>
        );
      })}
    </div>
  );
}
