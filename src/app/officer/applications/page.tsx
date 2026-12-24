import type { Metadata } from "next";
import { Suspense } from "react";
import { ApplicationTable } from "@/components/application-table";
import { Filter, FilterBar } from "@/components/filter-bar";
import { INPUT } from "@/components/input-style";
import { ListPages } from "@/components/list-pages";
import { Loading } from "@/components/loading";
import { AreaHeader, Empty, Panel } from "@/components/page-parts";
import { Select } from "@/components/select";
import { applicationsHref } from "@/lib/application-list";
import { requireActor } from "@/lib/auth/actor";
import { BRANCHES, BRANCH_LABEL } from "@/lib/branches";
import { getPrisma } from "@/lib/db";
import { APPLICATIONS_A_PAGE, listCollegeApplications } from "@/lib/demo/officer-applications";
import { APPLICATION_STATUS_LABEL } from "@/lib/format";
import { APPLICATION_STATUSES, ApplicationListInput, type ApplicationSort } from "@/lib/validation";

export const metadata: Metadata = { title: "Applications" };

export default function OfficerApplicationsPage({ searchParams }: PageProps<"/officer/applications">) {
  return (
    <>
      <AreaHeader title="Applications">
        Every application to a drive at your college. The recruiter moves them on; you can follow them here.
      </AreaHeader>
      <Suspense fallback={<Loading shape="filters" />}>
        <Applications searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** For a phone, where the headings of the table, which sort it, are out of sight. */
const SORT_LABEL: Record<ApplicationSort, string> = {
  "-applied": "Newest first",
  applied: "Oldest first",
  student: "Student, A to Z",
  "-student": "Student, Z to A",
  job: "Job, A to Z",
  "-job": "Job, Z to A",
  "-cgpa": "Highest CGPA first",
  cgpa: "Lowest CGPA first",
  status: "Status, first stage first",
  "-status": "Status, last stage first",
};

async function Applications({ searchParams }: { searchParams: PageProps<"/officer/applications">["searchParams"] }) {
  const actor = await requireActor("OFFICER");
  const parsed = ApplicationListInput.safeParse(await searchParams);
  // Filters that don't pass the rules are ignored, and the officer is told.
  const { sort, page: asked, ...filters } = parsed.success ? parsed.data : ApplicationListInput.parse({});
  const filtering = Object.values(filters).some((v) => v !== undefined);
  const { rows, total, page, pages } = await listCollegeApplications(getPrisma(), actor, filters, {
    sort,
    page: asked,
  });
  const first = (page - 1) * APPLICATIONS_A_PAGE + 1;

  return (
    <>
      <FilterBar
        label="Filter applications"
        page="/officer/applications"
        current={{ ...filters, sort }}
        filtered={filtering || !parsed.success}
        problem={
          parsed.success
            ? null
            : "Those filters can't be used, so all applications are shown. Choose them again from the form."
        }
      >
        <Filter label="Status">
          <Select name="status" defaultValue={filters.status ?? ""}>
            <option value="">Any status</option>
            {APPLICATION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {APPLICATION_STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
        </Filter>
        <Filter label="Branch">
          <Select name="branch" defaultValue={filters.branch ?? ""}>
            <option value="">Any branch</option>
            {BRANCHES.map((b) => (
              <option key={b} value={b}>
                {BRANCH_LABEL[b]}
              </option>
            ))}
          </Select>
        </Filter>
        <Filter label="Company">
          <input name="company" defaultValue={filters.company} maxLength={60} className={INPUT} />
        </Filter>
        <Filter label="Job title">
          <input name="title" defaultValue={filters.title} maxLength={60} className={INPUT} />
        </Filter>
        <Filter label="Sort by" className="flex sm:hidden">
          <Select name="sort" defaultValue={sort}>
            {Object.entries(SORT_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Filter>
      </FilterBar>

      {total === 0 ? (
        <Empty icon="checklist">
          {filtering ? "No applications match your filters." : "No applications at your college yet."}
        </Empty>
      ) : (
        <Panel
          title="Applications at your college"
          icon="checklist"
          edgeToEdge
          action={
            <p className="text-sm">
              {pages > 1 && `${first} to ${first + rows.length - 1} of `}
              {total === 1 ? "1 application" : `${total} applications`}
            </p>
          }
        >
          <ApplicationTable
            rows={rows}
            sorting={{ now: sort, href: (next) => applicationsHref({ ...filters, sort: next }) }}
          />
        </Panel>
      )}
      <ListPages page={page} pages={pages} href={(n) => applicationsHref({ ...filters, sort, page: n })} />
    </>
  );
}
