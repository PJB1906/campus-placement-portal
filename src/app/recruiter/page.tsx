import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { saveCompany } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { BUTTON, TEXT_LINK } from "@/components/button-style";
import { DisplayNameForm } from "@/components/display-name-form";
import { TextField } from "@/components/fields";
import { StatTiles } from "@/components/figures";
import { Icon } from "@/components/icons";
import { JobFacts } from "@/components/job-facts";
import { NextStepPanel } from "@/components/next-step-panel";
import { CARD, Empty, Loading, PageHeader, Panel, Place, Section } from "@/components/page-parts";
import { DriveBadge } from "@/components/status-badge";
import { totalOf, totalsByStatus } from "@/lib/application-state";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { countApplicants } from "@/lib/demo/applications";
import { listCompanyJobs, type JobView } from "@/lib/demo/jobs";
import { recruiterNextStep, underWay } from "@/lib/next-step";

export const metadata: Metadata = { title: "Recruiter overview" };

export default function RecruiterPage() {
  return (
    <>
      <PageHeader title="Recruiter overview" />
      <Suspense fallback={<Loading />}>
        <RecruiterHome />
      </Suspense>
    </>
  );
}

const jobPage = (job: JobView) => `/recruiter/jobs/${job.id}`;

async function RecruiterHome() {
  const actor = await requireActor("RECRUITER");
  const db = getPrisma();
  // Every recruiter role is created with a company; guard anyway rather than fail the page.
  const [company, jobs, applicants] = actor.companyId
    ? await Promise.all([
        // Limited to the visitor's own world, like every query (D16).
        db.company.findFirst({
          where: { id: actor.companyId, ownerAuthUserId: actor.authUserId },
          select: { name: true, industry: true },
        }),
        listCompanyJobs(db, actor),
        countApplicants(db, actor),
      ])
    : [null, [], []];

  const cards = jobs.map((job) => ({
    job,
    applicants: totalsByStatus(applicants.filter((a) => job.drives.some((d) => d.id === a.driveId))),
  }));
  const counts = totalsByStatus(applicants);
  const drives = jobs.flatMap((job) => job.drives.map((d) => d.status));
  // A job with a new applicant first, then one with an applicant between shortlist and offer.
  const toReview = cards.find((c) => c.applicants.APPLIED) ?? cards.find((c) => underWay(c.applicants) > 0);

  return (
    <>
      {company && (
        <Place
          icon="briefcase"
          name={company.industry ? `${company.name}, ${company.industry}` : company.name}
          note="demo company you created"
          testId="company-name"
        />
      )}
      <NextStepPanel
        step={recruiterNextStep({
          jobs: jobs.length,
          drives,
          applications: counts,
          reviewHref: toReview ? jobPage(toReview.job) : null,
          jobHref: jobs[0] ? jobPage(jobs[0]) : null,
        })}
      />
      <StatTiles
        tiles={[
          { label: "Jobs posted", value: jobs.length },
          { label: "Open drives", value: drives.filter((s) => s === "APPROVED").length },
          { label: "Active applicants", value: underWay(counts) },
          { label: "Offers accepted", value: counts.ACCEPTED ?? 0 },
        ]}
      />
      <Section
        title="Your jobs"
        action={
          // The first job is the next step; later the panel above has its own button.
          <Link href="/recruiter/jobs/new" className={jobs.length === 0 ? BUTTON.primary : BUTTON.secondary}>
            <Icon name="plus" />
            Post a job
          </Link>
        }
      >
        {cards.length === 0 ? (
          <Empty icon="briefcase">No jobs yet.</Empty>
        ) : (
          <ul className="flex flex-col gap-4">
            {cards.map((c) => (
              <JobCard key={c.job.id} job={c.job} applicants={totalOf(c.applicants)} />
            ))}
          </ul>
        )}
      </Section>
      {company && (
        <Panel title="Your company" intro="Students see the name with every job you post.">
          <ActionForm
            action={saveCompany}
            submitLabel="Save company"
            tone="secondary"
            fieldLabels={{ name: "Company name", industry: "Industry" }}
          >
            <TextField name="name" label="Company name" defaultValue={company.name} maxLength={100} />
            <TextField
              name="industry"
              label="Industry"
              defaultValue={company.industry ?? ""}
              maxLength={60}
              required={false}
            />
          </ActionForm>
        </Panel>
      )}
      <DisplayNameForm fullName={actor.fullName} />
    </>
  );
}

function JobCard({ job, applicants }: { job: JobView; applicants: number }) {
  return (
    <li className={`${CARD} flex flex-col gap-3 p-4 sm:p-5`}>
      <h3 className="text-lg">
        <Link href={jobPage(job)} className={TEXT_LINK}>
          {job.title}
        </Link>
      </h3>
      <JobFacts
        job={job}
        more={[
          { icon: "user", name: "Applicants", value: applicants === 1 ? "1 applicant" : `${applicants} applicants` },
        ]}
      />
      {job.drives.length === 0 ? (
        <p className="text-muted">No drives requested</p>
      ) : (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {job.drives.map((d) => (
            <p key={d.id} className="flex flex-wrap items-center gap-2">
              {d.collegeName}: <DriveBadge status={d.status} />
            </p>
          ))}
        </div>
      )}
    </li>
  );
}
