import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createOfficerRole, createRecruiterRole, createStudentRole, switchRole } from "@/app/actions/onboarding";
import { ActionForm } from "@/components/action-form";
import { SelectField, TextField } from "@/components/fields";
import type { Role } from "@/generated/prisma/enums";
import { ACTIVE_ROLE_COOKIE, parseActiveRole } from "@/lib/auth/actor-cookie";
import { ROLE_HOME } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { listPersonas, listWorldColleges, ROLE_LABEL, ROLE_ORDER, type Persona } from "@/lib/demo/world";

const TITLE: Record<Role, string> = { OFFICER: "Placement officer", RECRUITER: "Recruiter", STUDENT: "Student" };
const NAME_LABELS = { fullName: "Your display name" };

export const metadata: Metadata = { title: "Your roles" };

export default function OnboardingPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold sm:text-3xl">Your demo roles</h1>
        <p className="text-zinc-700 dark:text-zinc-300">
          In this demo you can act as a placement officer, a recruiter and a student, one at a time. Everything you
          create stays in your own private demo; other visitors never see it.
        </p>
      </div>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Roles />
      </Suspense>
    </main>
  );
}

async function Roles() {
  const viewer = await getViewer();
  if (!viewer) redirect("/");
  const db = getPrisma();
  const [personas, colleges, cookieStore] = await Promise.all([
    listPersonas(db, viewer.authUserId),
    listWorldColleges(db, viewer.authUserId),
    cookies(),
  ]);
  const activeRole = parseActiveRole(cookieStore.get(ACTIVE_ROLE_COOKIE)?.value);
  const knownName = personas[0]?.fullName ?? "";

  return (
    <>
      {ROLE_ORDER.map((role) => {
        const persona = personas.find((p) => p.role === role);
        return (
          <section
            key={role}
            aria-labelledby={`role-${role}`}
            className="flex flex-col gap-3 rounded border border-zinc-300 p-4 dark:border-zinc-700"
          >
            <h2 id={`role-${role}`} className="text-lg font-semibold">
              {TITLE[role]}
            </h2>
            {persona ? (
              <ExistingRole persona={persona} active={activeRole === role} />
            ) : (
              <NewRole role={role} knownName={knownName} colleges={colleges} />
            )}
          </section>
        );
      })}
    </>
  );
}

function ExistingRole({ persona, active }: { persona: Persona; active: boolean }) {
  const place = persona.collegeName ?? persona.companyName;
  return (
    <>
      <p>
        {persona.fullName}
        {place && <span className="text-zinc-600 dark:text-zinc-400"> · {place} (demo)</span>}
      </p>
      {active ? (
        <Link href={ROLE_HOME[persona.role]} className="self-start underline">
          Go to the {ROLE_LABEL[persona.role]} area
        </Link>
      ) : (
        <form action={switchRole}>
          <input type="hidden" name="role" value={persona.role} />
          <button
            type="submit"
            className="rounded border border-zinc-500 px-4 py-2 dark:border-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Act as {ROLE_LABEL[persona.role]}
          </button>
        </form>
      )}
    </>
  );
}

function NewRole({
  role,
  knownName,
  colleges,
}: {
  role: Role;
  knownName: string;
  colleges: { id: string; name: string; city: string }[];
}) {
  const nameField = <TextField name="fullName" label="Your display name" defaultValue={knownName} maxLength={60} />;

  if (role === "OFFICER") {
    return (
      <ActionForm
        action={createOfficerRole}
        submitLabel="Create officer role"
        fieldLabels={{ ...NAME_LABELS, collegeName: "College name", city: "City" }}
      >
        {nameField}
        <TextField
          name="collegeName"
          label="College name"
          maxLength={100}
          hint="A made-up name; real colleges can't be used."
        />
        <TextField name="city" label="City" maxLength={60} />
      </ActionForm>
    );
  }
  if (role === "RECRUITER") {
    return (
      <ActionForm
        action={createRecruiterRole}
        submitLabel="Create recruiter role"
        fieldLabels={{ ...NAME_LABELS, companyName: "Company name", industry: "Industry" }}
      >
        {nameField}
        <TextField name="companyName" label="Company name" maxLength={100} hint="A made-up name." />
        <TextField name="industry" label="Industry" maxLength={60} required={false} />
      </ActionForm>
    );
  }
  if (colleges.length === 0) {
    return (
      <p className="text-zinc-700 dark:text-zinc-300">
        A student needs a college. Create one as a placement officer first, then come back here.
      </p>
    );
  }
  return (
    <ActionForm
      action={createStudentRole}
      submitLabel="Create student role"
      fieldLabels={{ ...NAME_LABELS, collegeId: "College" }}
    >
      {nameField}
      <SelectField
        name="collegeId"
        label="College"
        options={colleges.map((c) => ({ value: c.id, label: `${c.name}, ${c.city}` }))}
      />
    </ActionForm>
  );
}
