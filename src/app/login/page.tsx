import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NeedsJavaScript } from "@/components/needs-javascript";
import { ExistingLogin } from "@/components/role-login";
import type { Role } from "@/generated/prisma/enums";
import { claimedRole } from "@/lib/auth/actor";
import { ROLE_LOGIN } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { listPersonas } from "@/lib/demo/world";
import { ROLE_LABEL, ROLE_ORDER, ROLE_TITLE } from "@/lib/roles";

const ABOUT: Record<Role, string> = {
  OFFICER: "Runs placements at a college: approves drives, follows applications and reads the reports.",
  RECRUITER: "Hires for a company: posts jobs, asks colleges for a drive and makes offers.",
  STUDENT: "Looks for a job: fills in a profile, applies to drives and answers offers.",
};

export const metadata: Metadata = { title: "Log in" };

/** Choosing a role to log in to (D25). A visitor who is logged in switches roles here. */
export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold sm:text-3xl">Log in</h1>
        <p className="text-zinc-700 dark:text-zinc-300">
          Choose a role. No email or password is needed: your first login starts a private demo in this browser, and you
          play all three roles in it, one at a time. Other visitors never see it. It is deleted 30 days after you
          started it.
        </p>
      </div>
      <NeedsJavaScript />
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Roles />
      </Suspense>
    </main>
  );
}

async function Roles() {
  const viewer = await getViewer();
  const personas = viewer ? await listPersonas(getPrisma(), viewer.authUserId) : [];
  const active = await claimedRole();
  return ROLE_ORDER.map((role) => {
    const persona = personas.find((p) => p.role === role);
    return (
      <section
        key={role}
        aria-labelledby={`role-${role}`}
        className="flex flex-col gap-3 rounded border border-zinc-300 p-4 dark:border-zinc-700"
      >
        <h2 id={`role-${role}`} className="text-lg font-semibold">
          {ROLE_TITLE[role]}
        </h2>
        <p className="text-zinc-700 dark:text-zinc-300">{ABOUT[role]}</p>
        {persona ? (
          <ExistingLogin persona={persona} active={active === role} />
        ) : (
          <Link href={ROLE_LOGIN[role]} className="self-start underline">
            Log in as {ROLE_LABEL[role]}
          </Link>
        )}
      </section>
    );
  });
}
