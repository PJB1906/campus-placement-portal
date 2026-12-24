import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { saveCompany } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { SMALL_BUTTON, TEXT_LINK } from "@/components/button-style";
import { ByStatus } from "@/components/by-status";
import { DisplayNameForm } from "@/components/display-name-form";
import { TextField } from "@/components/fields";
import { StatTiles } from "@/components/figures";
import { Greeting } from "@/components/greeting";
import { Icon } from "@/components/icons";
import { JobFacts } from "@/components/job-facts";
import { AreaHeader, Columns, Loading, Panel } from "@/components/page-parts";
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
      <AreaHeader title="Recruiter overview" />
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

  const counts = totalsByStatus(applicants);
  const step = recruiterNextStep(
    jobs.map((job) => ({
      href: jobPage(job),
      drives: job.drives.map((d) => ({ status: d.status, applicants: applicants.filter((a) => a.driveId === d.id) })),
    })),
  );

  return (
    <>
      <Greeting
        name={actor.fullName}
        place={
          company && {
            icon: "briefcase",
            name: company.industry ? `${company.name}, ${company.industry}` : company.name,
            note: "demo company you created",
            testId: "company-name",
          }
        }
        step={step}
      />
      <StatTiles
        tiles={[
          { icon: "briefcase", label: "Jobs posted", value: jobs.length },
          {
            icon: "calendar",
            label: "Open drives",
            value: jobs.flatMap((job) => job.drives).filter((d) => d.status === "APPROVED").length,
          },
          { icon: "user", label: "Active applicants", value: underWay(counts) },
          { icon: "check", label: "Offers accepted", value: counts.ACCEPTED ?? 0 },
        ]}
      />
      <Columns uneven>
        <Panel
          title="Your jobs"
          icon="briefcase"
          edgeToEdge
          action={
            // The page's main button only when posting a job is the next step: then the panel above has none.
            <Link href="/recruiter/jobs/new" className={step.link ? SMALL_BUTTON.secondary : SMALL_BUTTON.primary}>
              <Icon name="plus" className="size-4" />
              Post a job
            </Link>
          }
        >
          {jobs.length === 0 ? (
            <p className="p-4 text-muted sm:p-6">No jobs yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {jobs.map((job) => (
                <JobRow
                  key={job.id}
                  job={job}
                  applicants={totalOf(
                    totalsByStatus(applicants.filter((a) => job.drives.some((d) => d.id === a.driveId))),
                  )}
                />
              ))}
            </ul>
          )}
        </Panel>
        {totalOf(counts) > 0 && <ByStatus title="Applicants by status" counts={counts} />}
      </Columns>
      <Columns>
        {company && (
          <Panel title="Your company" icon="building" intro="Students see the name with every job you post.">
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
      </Columns>
    </>
  );
}

function JobRow({ job, applicants }: { job: JobView; applicants: number }) {
  return (
    <li className="flex flex-col gap-2 p-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h3 className="min-w-0 font-semibold">
          <Link href={jobPage(job)} className={TEXT_LINK}>
            {job.title}
          </Link>
        </h3>
        {job.drives.length === 0 && <p className="text-sm text-muted">No drives requested</p>}
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {job.drives.map((d) => (
            <p key={d.id} className="flex flex-wrap items-center gap-2">
              {d.collegeName}: <DriveBadge status={d.status} />
            </p>
          ))}
        </div>
      </div>
      <JobFacts
        job={job}
        more={[
          { icon: "user", name: "Applicants", value: applicants === 1 ? "1 applicant" : `${applicants} applicants` },
        ]}
      />
    </li>
  );
}
