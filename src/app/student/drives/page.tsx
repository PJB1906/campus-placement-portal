import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { applyAction } from "@/app/actions/students";
import { ActionForm } from "@/components/action-form";
import { AreaHeader } from "@/components/area-header";
import { INPUT } from "@/components/input-style";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listStudentDrives, type DriveFilterValues, type StudentDrives } from "@/lib/demo/students";
import type { EligibilityReason } from "@/lib/eligibility";
import { formatBranches, formatDate, formatPackageRange } from "@/lib/format";
import { DriveFilters } from "@/lib/validation";

export const metadata: Metadata = { title: "Find drives" };

export default function StudentDrivesPage({ searchParams }: PageProps<"/student/drives">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <h1 className="text-2xl font-semibold sm:text-3xl">Drives</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Drives searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** What the drives a student doesn't qualify for need, in words. */
const NEED: Partial<Record<EligibilityReason, string>> = {
  CGPA_TOO_LOW: "a higher CGPA",
  BRANCH_NOT_ALLOWED: "another branch",
};

/**
 * Only CGPA and branch can show up here: the list holds approved drives at the student's own college
 * that they haven't applied to.
 */
function ineligibleLine({ count, reasons }: StudentDrives["ineligible"], filtering: boolean): string | null {
  if (count === 0) return null;
  const what = reasons
    .map((r) => NEED[r])
    .filter(Boolean)
    .join(" or ");
  const where = filtering ? "matching your filters" : "at your college";
  return count === 1 ? `1 more drive ${where} needs ${what}.` : `${count} more drives ${where} need ${what}.`;
}

/** Tells the student why a drive they expect isn't listed yet. */
function waitingLine(count: number): string | null {
  if (count === 0) return null;
  const drives = count === 1 ? "1 drive at your college is" : `${count} drives at your college are`;
  return `${drives} waiting for the placement officer's approval.`;
}

async function Drives({ searchParams }: { searchParams: PageProps<"/student/drives">["searchParams"] }) {
  const actor = await requireActor("STUDENT");
  const parsed = DriveFilters.safeParse(await searchParams);
  // Filters that don't pass the rules are ignored, and the student is told.
  const filters: DriveFilterValues = parsed.success ? parsed.data : {};
  const filtering = Object.values(filters).some((v) => v !== undefined);
  const drives = await listStudentDrives(getPrisma(), actor, filters);
  const extra = ineligibleLine(drives.ineligible, filtering);
  const waiting = waitingLine(drives.waiting);

  return (
    <>
      <AreaHeader actor={actor} />
      <div className="flex flex-wrap gap-4">
        <Link href="/student" className="underline">
          Back to your profile
        </Link>
        <Link href="/student/applications" className="underline">
          Your applications
        </Link>
      </div>

      <form role="search" aria-label="Filter drives" method="get" className="flex flex-col gap-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="font-medium">Job title</span>
            <input name="title" defaultValue={filters.title} maxLength={60} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Location</span>
            <input name="location" defaultValue={filters.location} maxLength={60} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">Pays at least (₹ a year)</span>
            <input
              name="minPackage"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              defaultValue={filters.minPackage}
              className={INPUT}
            />
          </label>
        </div>
        {!parsed.success && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            Those filters can&apos;t be used, so all drives are shown. Use letters, numbers and whole rupees.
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
            <Link href="/student/drives" className="self-center underline">
              Clear filters
            </Link>
          )}
        </div>
      </form>

      <section aria-labelledby="eligible-heading" className="flex flex-col gap-3">
        <h2 id="eligible-heading" className="text-lg font-semibold">
          Drives you can apply to
        </h2>
        {!drives.profileComplete ? (
          <p>
            Complete your profile to see the drives you can apply to.{" "}
            <Link href="/student" className="inline underline">
              Go to your profile
            </Link>
          </p>
        ) : drives.placed ? (
          <p>You have accepted an offer, so you can&apos;t apply to more drives.</p>
        ) : drives.eligible.length === 0 ? (
          <p>{filtering ? "No drives match your filters." : "No drives you can apply to yet."}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {drives.eligible.map((d) => (
              <li
                key={d.driveId}
                className="flex flex-col gap-2 rounded border border-zinc-300 p-3 dark:border-zinc-700"
              >
                <h3 className="font-medium">{d.title}</h3>
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  {d.companyName} · {d.location} · {formatPackageRange(d.minPackage, d.maxPackage)}
                </p>
                <p className="text-sm">
                  Minimum CGPA {d.minCgpa > 0 ? d.minCgpa : "none"} · {formatBranches(d.branches)}
                  {d.driveDate && ` · Drive on ${formatDate(d.driveDate)}`}
                </p>
                {/* The server checks eligibility again; on success the student lands on their applications. */}
                <ActionForm
                  action={applyAction}
                  submitLabel="Apply"
                  pendingLabel="Applying…"
                  submitName={`Apply to ${d.title} at ${d.companyName}`}
                  fieldLabels={{ driveId: "Drive" }}
                >
                  <input type="hidden" name="driveId" value={d.driveId} />
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
        {extra && <p className="text-sm text-zinc-700 dark:text-zinc-300">{extra}</p>}
        {waiting && <p className="text-sm text-zinc-700 dark:text-zinc-300">{waiting}</p>}
      </section>
    </>
  );
}
