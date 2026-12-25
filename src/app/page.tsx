import Link from "next/link";
import { BUTTON } from "@/components/button-style";
import { Icon, ROLE_ICON } from "@/components/icons";
import { NeedsJavaScript } from "@/components/needs-javascript";
import { CARD, Section } from "@/components/page-parts";
import { SitePage } from "@/components/site-page";
import { StageTrack } from "@/components/stage-track";
import type { Role } from "@/generated/prisma/enums";
import { LOGIN, ROLE_LOGIN } from "@/lib/auth/routes";
import { ROLE_ABOUT, ROLE_LABEL, ROLE_ORDER, ROLE_TITLE } from "@/lib/roles";

/** One placement from start to end, and who makes each move. */
const STEPS: { role: Role; title: string; text: string }[] = [
  { role: "RECRUITER", title: "Post a job", text: "With its package and rules, and request a drive at a college." },
  { role: "OFFICER", title: "Approve the drive", text: "Students can't see it before that." },
  { role: "STUDENT", title: "Apply", text: "Possible only when branch and CGPA fit the job's rules." },
  { role: "RECRUITER", title: "Shortlist, interview, offer", text: "In that order. No stage can be skipped." },
  { role: "STUDENT", title: "Accept or decline", text: "A student can accept only one offer." },
  { role: "OFFICER", title: "Read the report", text: "Worked out from the records each time it opens." },
];

export default function Home() {
  return (
    <SitePage>
      <div className="grid items-center gap-10 rounded-2xl border border-border bg-linear-to-r from-band to-band-warm p-5 sm:p-10 lg:grid-cols-2">
        <div className="flex flex-col items-start gap-5">
          <h1 className="text-3xl tracking-tight sm:text-5xl">Campus Placement Portal</h1>
          <p className="max-w-prose text-lg">
            From a posted job to an accepted offer, in one place for students, placement officers and recruiters.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href={LOGIN} className={`group ${BUTTON.primary}`}>
              Log in to the demo
              <Icon name="arrow" className="size-5 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
            <Link href="/benchmarks" className={BUTTON.secondary}>
              See real placement figures
            </Link>
          </div>
          <p className="max-w-prose text-sm">
            Portfolio demo. No real users. Each visitor&apos;s demo is private, and deleted after 30 days.
          </p>
          <NeedsJavaScript />
        </div>
        <Example />
      </div>

      <Section
        title="How a placement works"
        icon="checklist"
        intro="Six moves, each by one role. In the demo you make all of them."
      >
        <ol className="in-turn grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className={`${CARD} flex items-start gap-4 p-5`}>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                <Icon name={ROLE_ICON[step.role]} className="size-6" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-primary-strong">
                  {i + 1}. {ROLE_TITLE[step.role]}
                </p>
                <h3 className="text-lg">{step.title}</h3>
                <p className="text-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="A login for each role" icon="user">
        <ul className="in-turn grid gap-4 lg:grid-cols-3">
          {ROLE_ORDER.map((role) => (
            <li key={role} className={`${CARD} flex flex-col items-start gap-3 p-5`}>
              <h3 className="flex items-center gap-3 text-lg">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
                  <Icon name={ROLE_ICON[role]} className="size-6" />
                </span>
                {ROLE_TITLE[role]}
              </h3>
              <p className="flex-1 text-muted">{ROLE_ABOUT[role]}</p>
              <Link href={ROLE_LOGIN[role]} className={BUTTON.secondary}>
                Log in as {ROLE_LABEL[role]}
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </SitePage>
  );
}

/** A made-up application, drawn with the same parts as a real one. It is a picture, so screen readers skip it. */
function Example() {
  return (
    <div aria-hidden="true" className={`${CARD} flex flex-col gap-5 p-5 sm:p-6`}>
      <div>
        <p className="text-lg font-semibold">Graduate Engineer</p>
        <p className="text-sm text-muted">Example Labs · Pune · ₹7,50,000 a year</p>
      </div>
      <StageTrack
        status="OFFERED"
        history={[
          { status: "APPLIED", on: "2027-01-04" },
          { status: "SHORTLISTED", on: "2027-01-08" },
          { status: "INTERVIEWED", on: "2027-01-14" },
          { status: "OFFERED", on: "2027-01-18" },
        ]}
      />
      <p className="flex items-center gap-2 rounded-lg bg-warning-soft px-4 py-3 font-medium text-warning">
        <Icon name="letter" />
        Offer waiting for the student&apos;s answer
      </p>
    </div>
  );
}
