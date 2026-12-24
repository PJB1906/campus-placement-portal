/**
 * The login page of one role (D25). A visitor who already has the role logs in with one button. Anyone else fills in
 * a short form, which creates the role. A student needs a college, so as long as the visitor's demo has none, the
 * student's page leads to the officer's login instead.
 */
import Link from "next/link";
import { Suspense } from "react";
import { firstOfficerLogin, firstRecruiterLogin, firstStudentLogin, logIn } from "@/app/actions/login";
import { SelectField, TextField } from "@/components/fields";
import { LoginForm } from "@/components/login-form";
import { NeedsJavaScript } from "@/components/needs-javascript";
import type { Role } from "@/generated/prisma/enums";
import { claimedRole } from "@/lib/auth/actor";
import { LOGIN, ROLE_HOME, ROLE_LOGIN } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { turnstileSiteKey } from "@/lib/captcha";
import { getPrisma } from "@/lib/db";
import { listPersonas, listWorldColleges, type Persona } from "@/lib/demo/world";
import { ROLE_LABEL, ROLE_TITLE } from "@/lib/roles";

export function RoleLoginPage({ role }: { role: Role }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <h1 className="text-2xl font-semibold sm:text-3xl">{ROLE_TITLE[role]} login</h1>
      <NeedsJavaScript />
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <RoleLogin role={role} />
      </Suspense>
      <Link href={LOGIN} className="self-start underline">
        Choose another role
      </Link>
    </main>
  );
}

async function RoleLogin({ role }: { role: Role }) {
  const viewer = await getViewer();
  const db = getPrisma();
  const [personas, colleges, active] = viewer
    ? await Promise.all([listPersonas(db, viewer.authUserId), listWorldColleges(db, viewer.authUserId), claimedRole()])
    : [[], [], null];
  const persona = personas.find((p) => p.role === role);
  if (persona) return <ExistingLogin persona={persona} active={active === role} />;
  if (role === "STUDENT" && colleges.length === 0) return <CollegeFirst />;
  return (
    <>
      <p className="text-zinc-700 dark:text-zinc-300">
        {viewer
          ? "Your first login sets up this role in your private demo."
          : "Your first login starts a private demo in this browser. It is deleted 30 days after you started it."}{" "}
        No email or password is needed. Please use made-up names.
      </p>
      <FirstLogin
        role={role}
        knownName={personas[0]?.fullName ?? ""}
        colleges={colleges}
        // Only opening a new demo account needs Cloudflare's check.
        siteKey={viewer ? null : turnstileSiteKey()}
      />
    </>
  );
}

/** A role the visitor already has: who they are in it, and one button. */
export function ExistingLogin({ persona, active }: { persona: Persona; active: boolean }) {
  const place = persona.collegeName ?? persona.companyName;
  return (
    <>
      <p>
        {persona.fullName}
        {place && <span className="text-zinc-600 dark:text-zinc-400"> · {place} (demo)</span>}
      </p>
      {active ? (
        <p>
          You are logged in.{" "}
          <Link href={ROLE_HOME[persona.role]} className="inline underline">
            Go to the {ROLE_LABEL[persona.role]} area
          </Link>
        </p>
      ) : (
        <form action={logIn}>
          <input type="hidden" name="role" value={persona.role} />
          <button
            type="submit"
            className="rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Log in as {ROLE_LABEL[persona.role]}
          </button>
        </form>
      )}
    </>
  );
}

function CollegeFirst() {
  return (
    <p className="text-zinc-700 dark:text-zinc-300">
      A student needs a college, and your demo has none yet.{" "}
      <Link href={ROLE_LOGIN.OFFICER} className="inline underline">
        Log in as officer first
      </Link>{" "}
      to set one up, then come back here.
    </p>
  );
}

function FirstLogin({
  role,
  knownName,
  colleges,
  siteKey,
}: {
  role: Role;
  knownName: string;
  colleges: { id: string; name: string; city: string }[];
  siteKey: string | null;
}) {
  const submitLabel = `Log in as ${ROLE_LABEL[role]}`;
  const nameField = <TextField name="fullName" label="Your display name" defaultValue={knownName} maxLength={60} />;

  if (role === "OFFICER") {
    return (
      <LoginForm
        action={firstOfficerLogin}
        siteKey={siteKey}
        submitLabel={submitLabel}
        fieldLabels={{ fullName: "Your display name", collegeName: "College name", city: "City" }}
      >
        {nameField}
        <TextField
          name="collegeName"
          label="College name"
          maxLength={100}
          hint="A made-up name; real colleges can't be used."
        />
        <TextField name="city" label="City" maxLength={60} />
      </LoginForm>
    );
  }
  if (role === "RECRUITER") {
    return (
      <LoginForm
        action={firstRecruiterLogin}
        siteKey={siteKey}
        submitLabel={submitLabel}
        fieldLabels={{ fullName: "Your display name", companyName: "Company name", industry: "Industry" }}
      >
        {nameField}
        <TextField name="companyName" label="Company name" maxLength={100} hint="A made-up name." />
        <TextField name="industry" label="Industry" maxLength={60} required={false} />
      </LoginForm>
    );
  }
  return (
    <LoginForm
      action={firstStudentLogin}
      siteKey={siteKey}
      submitLabel={submitLabel}
      fieldLabels={{ fullName: "Your display name", collegeId: "College" }}
    >
      {nameField}
      <SelectField
        name="collegeId"
        label="College"
        options={colleges.map((c) => ({ value: c.id, label: `${c.name}, ${c.city}` }))}
      />
    </LoginForm>
  );
}
