import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AreaHeader } from "@/components/area-header";
import { INPUT } from "@/components/fields";
import { requireActor } from "@/lib/auth/actor";
import { BRANCHES, BRANCH_LABEL, type Branch } from "@/lib/branches";
import { getPrisma } from "@/lib/db";
import { listCollegeApplications } from "@/lib/demo/officer-applications";
import { APPLICATION_STATUS_LABEL, formatDate, formatInr, OFFER_STATUS_LABEL } from "@/lib/format";
import { APPLICATION_STATUSES, ApplicationFilters, type ApplicationFilterValues } from "@/lib/validation";

export const metadata: Metadata = { title: "Applications" };

export default function OfficerApplicationsPage({ searchParams }: PageProps<"/officer/applications">) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Applications</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Applications searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const plural = (n: number) => (n === 1 ? "1 application" : `${n} applications`);

async function Applications({ searchParams }: { searchParams: PageProps<"/officer/applications">["searchParams"] }) {
  const actor = await requireActor("OFFICER");
  const parsed = ApplicationFilters.safeParse(await searchParams);
  // Filters that don't pass the rules are ignored, and the officer is told.
  const filters: ApplicationFilterValues = parsed.success ? parsed.data : {};
  const filtering = Object.values(filters).some((v) => v !== undefined);
  const { rows, total } = await listCollegeApplications(getPrisma(), actor, filters);

  return (
    <>
      <AreaHeader actor={actor} />
      <Link href="/officer" className="self-start underline">
        Back to your college
      </Link>

      <form role="search" aria-label="Filter applications" method="get" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="font-medium">Status</span>
            <select name="status" defaultValue={filters.status ?? ""} className={INPUT}>
              <option value="">Any status</option>
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {APPLICATION_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Branch</span>
            <select name="branch" defaultValue={filters.branch ?? ""} className={INPUT}>
              <option value="">Any branch</option>
              {BRANCHES.map((b) => (
                <option key={b} value={b}>
                  {BRANCH_LABEL[b]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Company</span>
            <input name="company" defaultValue={filters.company} maxLength={60} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Job title</span>
            <input name="title" defaultValue={filters.title} maxLength={60} className={INPUT} />
          </label>
        </div>
        {!parsed.success && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            Those filters can&apos;t be used, so all applications are shown. Choose them again from the form.
          </p>
        )}
        <div className="flex gap-3">
          <button
            type="submit"
            className="rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:hover:bg-zinc-300 dark:bg-zinc-100 dark:text-zinc-900"
          >
            Filter
          </button>
          {(filtering || !parsed.success) && (
            <Link href="/officer/applications" className="self-center underline">
              Clear filters
            </Link>
          )}
        </div>
      </form>

      <section aria-labelledby="applications-heading" className="flex flex-col gap-3">
        <h2 id="applications-heading" className="text-lg font-semibold">
          Applications at your college
        </h2>
        {total === 0 ? (
          <p>{filtering ? "No applications match your filters." : "No applications at your college yet."}</p>
        ) : (
          <>
            <p>
              {plural(total)}
              {rows.length < total && `, showing the newest ${rows.length}`}.
            </p>
            <ul className="flex flex-col gap-3">
              {rows.map((a) => (
                <li key={a.id} className="flex flex-col gap-1 rounded border border-zinc-300 p-3 dark:border-zinc-700">
                  <h3 className="font-medium">
                    {a.studentName} · {a.title}
                  </h3>
                  <p className="text-sm text-zinc-700 dark:text-zinc-300">
                    {a.companyName} · {a.branch ? BRANCH_LABEL[a.branch as Branch] : "No branch"} · CGPA{" "}
                    {a.cgpa ?? "not given"} · Applied on {formatDate(a.appliedOn)}
                  </p>
                  <p>
                    Status: <strong data-testid="application-status">{APPLICATION_STATUS_LABEL[a.status]}</strong>
                  </p>
                  {a.offer && (
                    <p className="text-sm">
                      Offer: {formatInr(a.offer.offerPackage)} a year · {OFFER_STATUS_LABEL[a.offer.status]}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
