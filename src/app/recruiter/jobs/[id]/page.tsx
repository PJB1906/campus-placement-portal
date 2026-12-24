import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { deleteJobAction, requestDriveAction, updateJobAction } from "@/app/actions/jobs";
import { ActionForm } from "@/components/action-form";
import { ApplicantCard } from "@/components/applicant-card";
import { QUIET_BUTTON, TEXT_LINK } from "@/components/button-style";
import { ConfirmForm } from "@/components/confirm-form";
import { Disclosure, Disclosures } from "@/components/disclosure";
import { CheckboxGroup } from "@/components/fields";
import { Icon } from "@/components/icons";
import { JobFacts } from "@/components/job-facts";
import { JobForm } from "@/components/job-form";
import { Loading } from "@/components/loading";
import { AreaHeader, CARD, Empty, Notice, Section } from "@/components/page-parts";
import { DriveBadge } from "@/components/status-badge";
import { requireActor } from "@/lib/auth/actor";
import { ROLE_LOGIN } from "@/lib/auth/routes";
import { getPrisma } from "@/lib/db";
import { listJobApplicants } from "@/lib/demo/applications";
import { getCompanyJob } from "@/lib/demo/jobs";
import { listWorldColleges } from "@/lib/demo/world";
import { formatDate } from "@/lib/format";
import { addYear, todayInIndia } from "@/lib/validation";

export const metadata: Metadata = { title: "Job" };

export default function JobPage({ params }: PageProps<"/recruiter/jobs/[id]">) {
  return (
    <Suspense
      fallback={
        <>
          <AreaHeader title="Job" />
          <Loading shape="cards" />
        </>
      }
    >
      <Job params={params} />
    </Suspense>
  );
}

async function Job({ params }: { params: PageProps<"/recruiter/jobs/[id]">["params"] }) {
  const actor = await requireActor("RECRUITER");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const db = getPrisma();
  // Only the recruiter's own job: another visitor's job id shows "not found".
  const job = await getCompanyJob(db, actor, id);
  if (!job) notFound();
  const [colleges, applicants] = await Promise.all([
    listWorldColleges(db, actor.authUserId),
    listJobApplicants(db, actor, job.id),
  ]);
  const today = todayInIndia();
  const openCollegeIds = new Set(
    job.drives.filter((d) => d.status === "REQUESTED" || d.status === "APPROVED").map((d) => d.collegeId),
  );
  const requestable = colleges.filter((c) => !openCollegeIds.has(c.id));

  return (
    <>
      <AreaHeader title={job.title} />
      <div className="flex flex-col gap-3">
        <Link href="/recruiter" className={`flex items-center gap-2 self-start ${TEXT_LINK}`}>
          <Icon name="back" className="size-4" />
          Back to your jobs
        </Link>
        <JobFacts job={job} />
      </div>

      <Section title="Drives" icon="calendar">
        {job.drives.length === 0 ? (
          <Empty icon="calendar">No drives requested yet.</Empty>
        ) : (
          <ul className="in-turn flex flex-col gap-3" data-testid="drive-list">
            {job.drives.map((d) => (
              <li key={d.id} className={`${CARD} flex flex-col gap-1 p-4 sm:px-6`}>
                <span className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                  <span className="min-w-0 font-medium">
                    {d.collegeName}, {d.collegeCity}
                    <span className="sr-only">: </span>
                  </span>
                  <DriveBadge status={d.status} />
                </span>
                {d.driveDate && <span className="text-sm text-muted">Drive on {formatDate(d.driveDate)}</span>}
              </li>
            ))}
          </ul>
        )}
        {job.drives.some((d) => d.status === "REQUESTED") && (
          <Notice tone="info">
            Students can&apos;t see a requested drive until the college&apos;s placement officer approves it. In this
            demo that is you:{" "}
            <Link href={ROLE_LOGIN.OFFICER} className="inline underline underline-offset-4">
              log in as officer
            </Link>{" "}
            and open Drive requests.
          </Notice>
        )}
        {colleges.length === 0 ? (
          <Notice tone="info">
            To request a drive you need a college. Create one as a placement officer first:{" "}
            <Link href={ROLE_LOGIN.OFFICER} className="inline underline underline-offset-4">
              log in as officer
            </Link>
            .
          </Notice>
        ) : requestable.length === 0 ? (
          <p className="text-muted">Every college in your demo already has an open request.</p>
        ) : (
          <div className={`${CARD} p-4 sm:p-6`}>
            <ActionForm
              action={requestDriveAction}
              submitLabel="Request drive"
              pendingLabel="Requesting…"
              tone={job.drives.length === 0 ? "primary" : "secondary"}
              fieldLabels={{ collegeIds: "Colleges" }}
              vanishes
            >
              <input type="hidden" name="jobId" value={job.id} />
              <CheckboxGroup
                name="collegeIds"
                legend="Request this job as a drive at"
                options={requestable.map((c) => ({ value: c.id, label: `${c.name}, ${c.city}` }))}
                hint="The college's placement officer approves or rejects each request."
              />
            </ActionForm>
          </div>
        )}
      </Section>

      <Section title="Applicants" icon="user">
        {!applicants || applicants.length === 0 ? (
          <Empty icon="user">No applicants yet. Students can apply once a college approves a drive for this job.</Empty>
        ) : (
          <ul className="in-turn flex flex-col gap-4">
            {applicants.map((a) => (
              <ApplicantCard
                key={a.id}
                applicant={a}
                packageRange={{ min: job.minPackage, max: job.maxPackage }}
                joiningWindow={{ from: today, to: addYear(today) }}
              />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Manage this job" icon="briefcase">
        <Disclosures>
          <Disclosure label="Edit job">
            <JobForm action={updateJobAction} submitLabel="Save job" tone="secondary" job={job} />
          </Disclosure>
          {job.drives.length === 0 && (
            // Only while the job has no drive requests. The server checks that too.
            <ConfirmForm
              action={deleteJobAction}
              fields={{ jobId: job.id }}
              label="Delete job"
              className={QUIET_BUTTON}
              question={`Delete ${job.title}?`}
              answer="Delete job"
              pendingLabel="Deleting…"
            >
              This can&apos;t be undone.
            </ConfirmForm>
          )}
        </Disclosures>
      </Section>
    </>
  );
}
