import Link from "next/link";
import type { ReactNode } from "react";
import { AppPicture, type Picture } from "@/components/app-picture";
import { BUTTON, TEXT_LINK } from "@/components/button-style";
import { Icon, ROLE_ICON, type IconName } from "@/components/icons";
import { NeedsJavaScript } from "@/components/needs-javascript";
import { CARD } from "@/components/page-parts";
import { PublicPage } from "@/components/public-page";
import type { Role } from "@/generated/prisma/enums";
import { LOGIN, ROLE_LOGIN } from "@/lib/auth/routes";
import { ROLE_DOES, ROLE_LABEL, ROLE_TITLE } from "@/lib/roles";
import { SITE_NAME } from "@/lib/site";
// Taken from the app by `npm run screenshots`.
import officerDark from "./pictures/officer-dark.webp";
import officerLight from "./pictures/officer-light.webp";
import overviewDark from "./pictures/overview-dark.webp";
import overviewLight from "./pictures/overview-light.webp";
import phoneDark from "./pictures/phone-dark.webp";
import phoneLight from "./pictures/phone-light.webp";
import recruiterDark from "./pictures/recruiter-dark.webp";
import recruiterLight from "./pictures/recruiter-light.webp";
import studentDark from "./pictures/student-dark.webp";
import studentLight from "./pictures/student-light.webp";

/** One placement from start to end, and who makes each move. */
const STEPS: { role: Role; title: string; text: string }[] = [
  { role: "RECRUITER", title: "Post a job", text: "With its package and rules, and request a drive at a college." },
  { role: "OFFICER", title: "Approve the drive", text: "Students can't see it before that." },
  { role: "STUDENT", title: "Apply", text: "Possible only when branch and CGPA fit the job's rules." },
  { role: "RECRUITER", title: "Shortlist, interview, offer", text: "In that order. No stage can be skipped." },
  { role: "STUDENT", title: "Accept or decline", text: "A student can accept only one offer." },
  { role: "OFFICER", title: "Read the report", text: "Worked out from the records each time it opens." },
];

/** What each role sees, with a page of the app itself. */
const SIDES: { role: Role; title: string; text: string; picture: Picture; alt: string }[] = [
  {
    role: "RECRUITER",
    title: "From the job post to the offer, on one page",
    text: "A job, its drives and everyone who applied stand together. Each applicant shows the moves that are allowed next, and nothing else.",
    picture: { light: recruiterLight, dark: recruiterDark },
    alt: "A recruiter's job page: an applicant's profile and the form for an offer",
  },
  {
    role: "OFFICER",
    title: "A placement report that adds up",
    text: "The rate, the packages by branch and by company: all of it is worked out from the applications themselves, so no total can drift away from the records.",
    picture: { light: officerLight, dark: officerDark },
    alt: "The officer's report: the placement rate as a ring, and the packages by branch",
  },
  {
    role: "STUDENT",
    title: "Always clear what comes next",
    text: "Students see the drives they qualify for, and where each of their applications stands. An offer waits until they answer it.",
    picture: { light: studentLight, dark: studentDark },
    alt: "A student's application: the stages it has passed, and an offer to accept or decline",
  },
];

const PROMISES: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "shield",
    title: "Rules that hold",
    text: "An application moves only through allowed steps, and the server checks each one, whatever the page shows.",
  },
  {
    icon: "bars",
    title: "Numbers you can trust",
    text: "Reports come from the records and not from separate totals. A page of its own checks the records against each other.",
  },
  {
    icon: "lock",
    title: "Private by design",
    text: "Every visitor gets a demo of their own, which other visitors never see. The site's own logs and counts hold no personal data.",
  },
];

export default function Home() {
  return (
    <PublicPage>
      <div className="-mt-6 w-full! overflow-x-clip bg-linear-to-b from-band via-band-warm via-55% to-background sm:-mt-10">
        <div className="page-width flex flex-col items-center gap-6 pt-12 text-center sm:pt-20">
          <p className="rounded-full bg-card px-4 py-1.5 text-sm font-medium">Portfolio demo. No real users.</p>
          <h1 className="max-w-4xl text-4xl leading-tight tracking-tight sm:text-6xl sm:leading-[1.1]">
            From a posted job to an accepted offer, in one place
          </h1>
          <p className="max-w-prose text-lg text-balance">
            {SITE_NAME} brings students, placement officers and recruiters together. Play all three roles yourself: no
            email, no password.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href={LOGIN} className={`group ${BUTTON.primary}`}>
              Log in to the demo
              <Icon name="arrow" className="size-5 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
            <Link href="/benchmarks" className={BUTTON.secondary}>
              See real placement figures
            </Link>
          </div>
          <NeedsJavaScript />
          <div className="relative mt-4 w-full max-w-5xl max-sm:max-w-64">
            <Frame className="max-sm:hidden lg:mr-20">
              <AppPicture
                picture={{ light: overviewLight, dark: overviewDark }}
                alt="The placement officer's overview: what to do next, four figures, the newest applications and a chart by status"
                sizes="(min-width: 64rem) 59rem, 100vw"
                className="rounded-lg"
              />
            </Frame>
            <div className="overflow-hidden rounded-4xl border-6 border-brand bg-card shadow-2xl sm:hidden lg:absolute lg:right-0 lg:-bottom-6 lg:block lg:w-52">
              <AppPicture
                picture={{ light: phoneLight, dark: phoneDark }}
                alt="A student's application on a phone, with an offer to accept or decline"
                sizes="16rem"
              />
            </div>
          </div>
        </div>
      </div>

      <section aria-label="How a placement works" className="on-sight mt-8 flex flex-col gap-8 sm:mt-14">
        <Heading title="How a placement works">Six moves, each by one role. In the demo you make all of them.</Heading>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className={`${CARD} flex items-start gap-4 p-5`}>
              <Sign icon={ROLE_ICON[step.role]} />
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
      </section>

      {SIDES.map((side, i) => (
        <section
          key={side.role}
          aria-label={ROLE_TITLE[side.role]}
          className={`on-sight mt-8 grid items-center gap-8 sm:mt-14 lg:gap-14 ${i % 2 === 0 ? "lg:grid-cols-[2fr_3fr]" : "lg:grid-cols-[3fr_2fr]"}`}
        >
          <div className={`flex flex-col items-start gap-4 ${i % 2 === 1 ? "lg:order-last" : ""}`}>
            <p className="flex items-center gap-3 font-semibold text-primary-strong">
              <Sign icon={ROLE_ICON[side.role]} />
              {ROLE_TITLE[side.role]}
            </p>
            <h2 className="text-2xl tracking-tight sm:text-3xl">{side.title}</h2>
            <p className="text-muted">{side.text}</p>
            <ul className="flex flex-col gap-2">
              {ROLE_DOES[side.role].map((move) => (
                <li key={move} className="flex items-start gap-2">
                  <Icon name="check" className="mt-0.5 size-5 text-success" />
                  <span className="min-w-0">{move}</span>
                </li>
              ))}
            </ul>
            <Link href={ROLE_LOGIN[side.role]} className={BUTTON.secondary}>
              Log in as {ROLE_LABEL[side.role]}
            </Link>
          </div>
          <Frame>
            <AppPicture
              picture={side.picture}
              alt={side.alt}
              sizes="(min-width: 64rem) 42rem, 100vw"
              className="rounded-lg"
            />
          </Frame>
        </section>
      ))}

      <section aria-label="What it gets right" className="on-sight mt-8 flex flex-col gap-8 sm:mt-14">
        <Heading title="What it gets right">
          Placements kept in spreadsheets and email go wrong in three places. This is how they are solved here.
        </Heading>
        <ul className="grid gap-4 lg:grid-cols-3">
          {PROMISES.map((promise) => (
            <li key={promise.title} className={`${CARD} flex flex-col gap-3 p-6`}>
              <Sign icon={promise.icon} />
              <h3 className="text-lg">{promise.title}</h3>
              <p className="text-muted">{promise.text}</p>
            </li>
          ))}
        </ul>
        <p className="text-center text-balance text-muted">
          For comparison, the Benchmarks page shows{" "}
          <Link href="/benchmarks" className={`inline ${TEXT_LINK}`}>
            what institutes have really published
          </Link>
          , each figure with its source.
        </p>
      </section>

      <section
        aria-label="Try it"
        className="on-sight mt-8 flex flex-wrap items-center justify-between gap-x-10 gap-y-5 rounded-2xl bg-brand p-6 text-on-brand [--ring:var(--on-brand)] sm:mt-14 sm:mb-6 sm:p-10"
      >
        <div className="flex max-w-prose min-w-0 flex-col gap-1">
          <h2 className="text-2xl tracking-tight">Try it with made-up names</h2>
          <p>
            Your first login starts a private demo in this browser. It is deleted after 30 days. You can end it before
            that, but what you typed stays stored until then.
          </p>
        </div>
        <Link href={LOGIN} className={BUTTON.onBrand}>
          Choose a role
          <Icon name="arrow" />
        </Link>
      </section>
    </PublicPage>
  );
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-prose flex-col gap-2 text-center">
      <h2 className="text-2xl tracking-tight sm:text-3xl">{title}</h2>
      <p className="text-balance text-muted">{children}</p>
    </div>
  );
}

function Sign({ icon }: { icon: IconName }) {
  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong">
      <Icon name={icon} className="size-6" />
    </span>
  );
}

/** The edge around a picture of the app, like that of a window. */
function Frame({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-xl border border-border bg-card p-1.5 shadow-2xl sm:p-2 ${className}`}>{children}</div>
  );
}
