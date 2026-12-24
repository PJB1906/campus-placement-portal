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
import { PublicPage } from "@/components/public-page";
import { SubmitButton } from "@/components/submit-button";
import type { Role } from "@/generated/prisma/enums";
import { claimedRole } from "@/lib/auth/actor";
import { ROLE_HOME, ROLE_LOGIN } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { turnstileSiteKey } from "@/lib/captcha";
import { getPrisma } from "@/lib/db";
import { listPersonas, listWorldColleges, type Persona } from "@/lib/demo/world";
import { ROLE_ABOUT, ROLE_DOES, ROLE_LABEL, ROLE_ORDER, ROLE_TITLE } from "@/lib/roles";

export function RoleLoginPage({ role }: { role: Role }) {
  return (
    <PublicPage>
      <div className="flex flex-col items-center gap-6">
        <RoleTabs current={role} />
        <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-card shadow-lg lg:grid-cols-[2fr_3fr]">
          <div className="flex flex-col gap-5 bg-brand p-5 text-on-brand sm:p-8">
            <div className="flex items-center gap-4 lg:flex-col lg:items-start">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-raised">
                <Icon name={ROLE_ICON[role]} className="size-7" />
              </span>
              <h1 className="text-2xl tracking-tight sm:text-3xl">{ROLE_TITLE[role]} login</h1>
            </div>
            <p>{ROLE_ABOUT[role]}</p>
            {/* On a phone the form comes first. */}
            <ul className="flex flex-col gap-2.5 max-lg:hidden">
              {ROLE_DOES[role].map((move) => (
                <li key={move} className="flex items-start gap-2.5">
                  <Icon name="check" className="mt-0.5 size-5" />
                  <span className="min-w-0">{move}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-5 p-5 sm:p-8">
            <NeedsJavaScript />
            <Suspense fallback={<Loading shape="form" />}>
              <RoleLogin role={role} />
            </Suspense>
          </div>
        </div>
      </div>
    </PublicPage>
  );
}

/** Straight to the login of another role. */
function RoleTabs({ current }: { current: Role }) {
  return (
    <nav aria-label="Roles">
      <ul className="marked flex flex-wrap justify-center gap-1 rounded-xl border border-border bg-card p-1">
        {ROLE_ORDER.map((role) => (
          <li key={role}>
            <Link
              href={ROLE_LOGIN[role]}
              aria-current={role === current ? "page" : undefined}
              className="flex items-center gap-2 rounded-lg px-3 py-2 font-medium text-muted transition-colors duration-200 not-aria-[current]:hover:bg-subtle not-aria-[current]:hover:text-foreground aria-[current]:text-on-brand"
            >
              <Icon name={ROLE_ICON[role]} className="size-5 max-sm:hidden" />
              {ROLE_TITLE[role]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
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
