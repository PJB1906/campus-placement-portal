import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { saveCompany } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { DisplayNameForm } from "@/components/display-name-form";
import { AreaHeader } from "@/components/area-header";
import { TextField } from "@/components/fields";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listCompanyJobs } from "@/lib/demo/jobs";
import { DRIVE_STATUS_LABEL, formatPackageRange } from "@/lib/format";

export const metadata: Metadata = { title: "Recruiter home" };

export default function RecruiterPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Recruiter</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <RecruiterHome />
      </Suspense>
    </main>
  );
}

async function RecruiterHome() {
  const actor = await requireActor("RECRUITER");
  // Limited to the visitor's own world, like every query (D16).
  const company = actor.companyId
    ? await getPrisma().company.findFirst({
        where: { id: actor.companyId, ownerAuthUserId: actor.authUserId },
        select: { name: true, industry: true },
      })
    : null;

  // Every recruiter role is created with a company; guard anyway rather than fail the page.
  const jobs = actor.companyId ? await listCompanyJobs(getPrisma(), actor) : [];

  return (
    <>
      <AreaHeader actor={actor} />
      <section aria-labelledby="jobs-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="jobs-heading" className="text-lg font-semibold">
            Your jobs
          </h2>
          <Link
            href="/recruiter/jobs/new"
            className="rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:hover:bg-zinc-300 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Post a job
          </Link>
        </div>
        {jobs.length === 0 ? (
          <p>No jobs yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {jobs.map((job) => (
              <li key={job.id} className="rounded border border-zinc-300 p-3 dark:border-zinc-700">
                <Link href={`/recruiter/jobs/${job.id}`} className="font-medium underline">
                  {job.title}
                </Link>
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  {job.location} · {formatPackageRange(job.minPackage, job.maxPackage)}
                </p>
                <p className="text-sm">
                  {job.drives.length === 0
                    ? "No drives requested"
                    : job.drives.map((d) => `${d.collegeName}: ${DRIVE_STATUS_LABEL[d.status]}`).join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      {company && (
        <section aria-labelledby="company-heading" className="flex flex-col gap-3">
          <h2 id="company-heading" className="text-lg font-semibold">
            Your company
          </h2>
          <p data-testid="company-name">
            {company.name}
            {company.industry && `, ${company.industry}`}
            <span className="text-zinc-600 dark:text-zinc-400"> (demo company you created)</span>
          </p>
          <ActionForm
            action={saveCompany}
            submitLabel="Save company"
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
        </section>
      )}
      <DisplayNameForm fullName={actor.fullName} />
    </>
  );
}
