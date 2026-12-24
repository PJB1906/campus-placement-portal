import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { deleteJobAction, requestDriveAction, updateJobAction } from "@/app/actions/jobs";
import { ActionForm } from "@/components/action-form";
import { ApplicantCard } from "@/components/applicant-card";
import { AreaHeader } from "@/components/area-header";
import { CheckboxGroup } from "@/components/fields";
import { JobForm } from "@/components/job-form";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listJobApplicants } from "@/lib/demo/applications";
import { getCompanyJob } from "@/lib/demo/jobs";
import { listWorldColleges } from "@/lib/demo/world";
import { DRIVE_STATUS_LABEL, formatBranches, formatPackageRange } from "@/lib/format";
import { addYear, todayInIndia } from "@/lib/validation";

export const metadata: Metadata = { title: "Job" };

export default function JobPage({ params }: PageProps<"/recruiter/jobs/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Job params={params} />
      </Suspense>
    </main>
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
  const colleges = await listWorldColleges(db, actor.authUserId);
  const applicants = (await listJobApplicants(db, actor, job.id)) ?? [];
  const today = todayInIndia();
  const openCollegeIds = new Set(
    job.drives.filter((d) => d.status === "REQUESTED" || d.status === "APPROVED").map((d) => d.collegeId),
  );
  const requestable = colleges.filter((c) => !openCollegeIds.has(c.id));

  return (
    <>
      <h1 className="text-2xl font-semibold sm:text-3xl">{job.title}</h1>
      <AreaHeader actor={actor} />
      <Link href="/recruiter" className="self-start underline">
        Back to your jobs
      </Link>
      <p className="text-zinc-700 dark:text-zinc-300">
        {job.location} · {formatPackageRange(job.minPackage, job.maxPackage)} · Minimum CGPA{" "}
        {job.minCgpa > 0 ? job.minCgpa : "none"} · {formatBranches(job.branches)}
      </p>

      <section aria-labelledby="drives-heading" className="flex flex-col gap-3">
        <h2 id="drives-heading" className="text-lg font-semibold">
          Drives
        </h2>
        {job.drives.length === 0 ? (
          <p>No drives requested yet.</p>
        ) : (
          <ul className="flex flex-col gap-1" data-testid="drive-list">
            {job.drives.map((d) => (
              <li key={d.id}>
                {d.collegeName}, {d.collegeCity}: <strong>{DRIVE_STATUS_LABEL[d.status]}</strong>
              </li>
            ))}
          </ul>
        )}
        {job.drives.some((d) => d.status === "REQUESTED") && (
          <p className="text-zinc-700 dark:text-zinc-300">
            Students can&apos;t see a requested drive until the college&apos;s placement officer approves it. In this
            demo that is you: switch role to the officer and open Drive requests.
          </p>
        )}
        {colleges.length === 0 ? (
          <p className="text-zinc-700 dark:text-zinc-300">
            To request a drive you need a college. Create one as a placement officer first.
          </p>
        ) : requestable.length === 0 ? (
          <p className="text-zinc-700 dark:text-zinc-300">Every college in your demo already has an open request.</p>
        ) : (
          <ActionForm action={requestDriveAction} submitLabel="Request drive" fieldLabels={{ collegeIds: "Colleges" }}>
            <input type="hidden" name="jobId" value={job.id} />
            <CheckboxGroup
              name="collegeIds"
              legend="Request this job as a drive at"
              options={requestable.map((c) => ({ value: c.id, label: `${c.name}, ${c.city}` }))}
              hint="The college's placement officer approves or rejects each request."
            />
          </ActionForm>
        )}
      </section>

      <section aria-labelledby="applicants-heading" className="flex flex-col gap-3">
        <h2 id="applicants-heading" className="text-lg font-semibold">
          Applicants
        </h2>
        {applicants.length === 0 ? (
          <p>No applicants yet. Students can apply once a college approves a drive for this job.</p>
        ) : (
          <ul className="flex flex-col gap-3">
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
      </section>

      <section aria-labelledby="edit-heading" className="flex flex-col gap-3">
        <h2 id="edit-heading" className="text-lg font-semibold">
          Edit job
        </h2>
        <JobForm action={updateJobAction} submitLabel="Save job" job={job} />
      </section>

      {job.drives.length === 0 && (
        <section aria-labelledby="delete-heading" className="flex flex-col gap-3">
          <h2 id="delete-heading" className="text-lg font-semibold">
            Delete job
          </h2>
          <ActionForm action={deleteJobAction} submitLabel="Delete job" fieldLabels={{ jobId: "Job" }}>
            <input type="hidden" name="jobId" value={job.id} />
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Only possible while the job has no drive requests.
            </p>
          </ActionForm>
        </section>
      )}
    </>
  );
}
