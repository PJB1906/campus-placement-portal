import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { applyAction } from "@/app/actions/students";
import { ActionForm } from "@/components/action-form";
import { TEXT_LINK } from "@/components/button-style";
import { Disclosures } from "@/components/disclosure";
import { Filter, FilterBar } from "@/components/filter-bar";
import { INPUT } from "@/components/input-style";
import { JobDescription, JobFacts } from "@/components/job-facts";
import { CARD, Empty, Loading, PageHeader, Section } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listStudentDrives, type DriveFilterValues, type StudentDrives } from "@/lib/demo/students";
import type { EligibilityReason } from "@/lib/eligibility";
import { formatDate } from "@/lib/format";
import { DriveFilters } from "@/lib/validation";

export const metadata: Metadata = { title: "Find drives" };

export default function StudentDrivesPage({ searchParams }: PageProps<"/student/drives">) {
  return (
    <>
      <PageHeader title="Find drives">
        Approved drives at your college. You see the ones your branch and CGPA fit.
      </PageHeader>
      <Suspense fallback={<Loading />}>
        <Drives searchParams={searchParams} />
      </Suspense>
    </>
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
      <FilterBar
        label="Filter drives"
        clearHref={filtering || !parsed.success ? "/student/drives" : null}
        problem={
          parsed.success
            ? null
            : "Those filters can't be used, so all drives are shown. Use letters, numbers and whole rupees."
        }
      >
        <Filter label="Job title">
          <input name="title" defaultValue={filters.title} maxLength={60} className={INPUT} />
        </Filter>
        <Filter label="Location">
          <input name="location" defaultValue={filters.location} maxLength={60} className={INPUT} />
        </Filter>
        <Filter label="Pays at least (₹ a year)">
          <input
            name="minPackage"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            defaultValue={filters.minPackage}
            className={INPUT}
          />
        </Filter>
      </FilterBar>

      <Section title="Drives you can apply to">
        {!drives.profileComplete ? (
          <Empty icon="user">
            Complete your profile to see the drives you can apply to.{" "}
            <Link href="/student" className={`inline ${TEXT_LINK}`}>
              Go to your profile
            </Link>
          </Empty>
        ) : drives.placed ? (
          <Empty icon="check">You have accepted an offer, so you can&apos;t apply to more drives.</Empty>
        ) : drives.eligible.length === 0 ? (
          <Empty icon="search">{filtering ? "No drives match your filters." : "No drives you can apply to yet."}</Empty>
        ) : (
          <ul className="flex flex-col gap-4">
            {drives.eligible.map((d) => (
              <li key={d.driveId} className={`${CARD} flex flex-col gap-4 p-4 sm:p-5`}>
                <div className="flex flex-col gap-2">
                  <h3 className="text-lg">{d.title}</h3>
                  <JobFacts
                    job={d}
                    company={d.companyName}
                    more={
                      d.driveDate
                        ? [{ icon: "calendar", name: "Drive date", value: `Drive on ${formatDate(d.driveDate)}` }]
                        : []
                    }
                  />
                </div>
                <Disclosures>
                  <JobDescription about={`${d.title} at ${d.companyName}`}>{d.description}</JobDescription>
                </Disclosures>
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
        {extra && <p className="text-muted">{extra}</p>}
        {waiting && <p className="text-muted">{waiting}</p>}
      </Section>
    </>
  );
}
