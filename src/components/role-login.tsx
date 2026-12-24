/**
 * The login page of one role (D25). A visitor who already has the role logs in with one button. Anyone else fills in
 * a short form, which creates the role. A student needs a college, so as long as the visitor's demo has none, the
 * student's page leads to the officer's login instead.
 */
import Link from "next/link";
import { Suspense } from "react";
import { firstOfficerLogin, firstRecruiterLogin, firstStudentLogin, logIn } from "@/app/actions/login";
import { BUTTON, TEXT_LINK } from "@/components/button-style";
import { SelectField, TextField } from "@/components/fields";
import { Icon, ROLE_ICON } from "@/components/icons";
import { LoginForm } from "@/components/login-form";
import { NeedsJavaScript } from "@/components/needs-javascript";
import { Loading } from "@/components/loading";
import { CARD } from "@/components/page-parts";
import { SitePage } from "@/components/site-page";
import { SubmitButton } from "@/components/submit-button";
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
    <SitePage>
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
        <div className={CARD}>
          <div className="flex items-center gap-4 rounded-t-[calc(var(--radius-xl)-1px)] bg-linear-to-r from-band to-band-warm px-5 py-5 sm:px-8">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-card text-primary-strong">
              <Icon name={ROLE_ICON[role]} className="size-7" />
            </span>
            <h1 className="text-2xl tracking-tight sm:text-3xl">{ROLE_TITLE[role]} login</h1>
          </div>
          <div className="flex flex-col gap-5 p-5 sm:p-8">
            <NeedsJavaScript />
            <Suspense fallback={<Loading shape="form" />}>
              <RoleLogin role={role} />
            </Suspense>
          </div>
        </div>
        <Link href={LOGIN} className={`inline-flex items-center gap-2 self-start ${TEXT_LINK}`}>
          <Icon name="back" />
          Choose another role
        </Link>
      </div>
    </SitePage>
  );
}

async function RoleLogin({ role }: { role: Role }) {
  const viewer = await getViewer();
  const db = getPrisma();
  const [personas, colleges, active] = viewer
    ? await Promise.all([listPersonas(db, viewer.authUserId), listWorldColleges(db, viewer.authUserId), claimedRole()])
    : [[], [], null];
  const persona = personas.find((p) => p.role === role);
  if (persona) {
    return (
      <>
        {active === role && <p>You are logged in.</p>}
        <ExistingLogin persona={persona} active={active === role} />
      </>
    );
  }
  if (role === "STUDENT" && colleges.length === 0) return <CollegeFirst />;
  return (
    <>
      <p className="text-muted">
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
export function ExistingLogin({
  persona,
  active,
  tone = "primary",
}: {
  persona: Persona;
  active: boolean;
  tone?: "primary" | "secondary";
}) {
  const place = persona.collegeName ?? persona.companyName;
  return (
    <>
      <p>
        <strong className="font-semibold">{persona.fullName}</strong>
        {place && <span className="text-muted"> · {place} (demo)</span>}
      </p>
      {active ? (
        <p>
          <Link href={ROLE_HOME[persona.role]} className={BUTTON[tone]}>
            Go to the {ROLE_LABEL[persona.role]} area
          </Link>
        </p>
      ) : (
        <form action={logIn}>
          <input type="hidden" name="role" value={persona.role} />
          <SubmitButton className={BUTTON[tone]}>Log in as {ROLE_LABEL[persona.role]}</SubmitButton>
        </form>
      )}
    </>
  );
}

function CollegeFirst() {
  return (
    <p>
      A student needs a college, and your demo has none yet.{" "}
      <Link href={ROLE_LOGIN.OFFICER} className={`inline ${TEXT_LINK}`}>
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
