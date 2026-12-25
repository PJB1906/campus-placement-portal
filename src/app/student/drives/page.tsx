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
import { Loading } from "@/components/loading";
import { AreaHeader, CARD, Empty, Section } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { ROLE_SETTINGS } from "@/lib/auth/routes";
import { getPrisma } from "@/lib/db";
import { listStudentDrives, type DriveFilterValues, type StudentDrives } from "@/lib/demo/students";
import { formatDate, formatNeeds } from "@/lib/format";
import { DriveFilters } from "@/lib/validation";

export const metadata: Metadata = { title: "Find drives" };

export default function StudentDrivesPage({ searchParams }: PageProps<"/student/drives">) {
  return (
    <>
      <AreaHeader title="Find drives">
        Approved drives at your college. You see the ones your branch and CGPA fit.
      </AreaHeader>
      <Suspense fallback={<Loading shape="filters" />}>
        <Drives searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/**
 * Only CGPA and branch can show up here: the list holds approved drives at the student's own college
 * that they haven't applied to.
 */
function ineligibleLine(ineligible: StudentDrives["ineligible"], filtering: boolean): string | null {
  const { count } = ineligible;
  if (count === 0) return null;
  const what = formatNeeds(ineligible);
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
  const count = drives.eligible.length;
  const nothing = filtering ? "No drives match your filters." : "No drives you can apply to yet.";

  return (
    <>
      <FilterBar
        label="Filter drives"
        page="/student/drives"
        current={filters}
        filtered={filtering || !parsed.success}
        // Before the profile is filled in, and after an accepted offer, the list says why it is empty.
        found={
          !drives.profileComplete || drives.placed
            ? ""
            : count === 0
              ? nothing
              : count === 1
                ? "1 drive"
                : `${count} drives`
        }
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

      <Section title="Drives you can apply to" icon="calendar">
        {!drives.profileComplete ? (
          <Empty icon="user">
            Complete your profile to see the drives you can apply to.{" "}
            <Link href={ROLE_SETTINGS.STUDENT} className={`inline ${TEXT_LINK}`}>
              Go to your profile
            </Link>
          </Empty>
        ) : drives.placed ? (
          <Empty icon="check">You have accepted an offer, so you can&apos;t apply to more drives.</Empty>
        ) : count === 0 ? (
          <Empty icon="search">{nothing}</Empty>
        ) : (
          <ul className="in-turn flex flex-col gap-4">
            {drives.eligible.map((d) => (
              <li key={d.driveId} className={`${CARD} flex flex-col gap-4 p-4 sm:p-6`}>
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
