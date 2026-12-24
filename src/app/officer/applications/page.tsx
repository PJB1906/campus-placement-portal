import type { Metadata } from "next";
import { Suspense } from "react";
import { Filter, FilterBar } from "@/components/filter-bar";
import { INPUT } from "@/components/input-style";
import { OfferLine } from "@/components/offer-line";
import { Loading } from "@/components/loading";
import { CARD, CardTop, Empty, Facts, AreaHeader, Section, type Fact } from "@/components/page-parts";
import { Select } from "@/components/select";
import { ApplicationBadge } from "@/components/status-badge";
import { requireActor } from "@/lib/auth/actor";
import { BRANCHES, BRANCH_LABEL, type Branch } from "@/lib/branches";
import { getPrisma } from "@/lib/db";
import { listCollegeApplications, type CollegeApplicationView } from "@/lib/demo/officer-applications";
import { APPLICATION_STATUS_LABEL, formatDate, OFFER_STATUS_LABEL } from "@/lib/format";
import { APPLICATION_STATUSES, ApplicationFilters, type ApplicationFilterValues } from "@/lib/validation";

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
      <FilterBar
        label="Filter applications"
        current={filters}
        clearHref={filtering || !parsed.success ? "/officer/applications" : null}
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
      </FilterBar>

      <Section title="Applications at your college" icon="checklist">
        {total === 0 ? (
          <Empty icon="checklist">
            {filtering ? "No applications match your filters." : "No applications at your college yet."}
          </Empty>
        ) : (
          <>
            <p className="text-muted">
              {plural(total)}
              {rows.length < total && `, showing the newest ${rows.length}`}.
            </p>
            <ul className={`${CARD} divide-y divide-border`}>
              {rows.map((a) => (
                <ApplicationRow key={a.id} application={a} />
              ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
}

function ApplicationRow({ application: a }: { application: CollegeApplicationView }) {
  const facts: Fact[] = [
    { icon: "building", name: "Company", value: a.companyName },
    { icon: "cap", name: "Branch", value: a.branch ? (BRANCH_LABEL[a.branch as Branch] ?? a.branch) : "No branch" },
    { icon: "star", name: "CGPA", value: `CGPA ${a.cgpa ?? "not given"}` },
    { icon: "calendar", name: "Applied on", value: `Applied on ${formatDate(a.appliedOn)}` },
  ];
  return (
    <li className="flex flex-col gap-3 p-4 sm:p-6">
      <CardTop title={`${a.studentName} · ${a.title}`} status={<ApplicationBadge status={a.status} />}>
        <Facts facts={facts} />
      </CardTop>
      {a.offer && <OfferLine offer={a.offer} label={OFFER_STATUS_LABEL[a.offer.status]} />}
    </li>
  );
}
