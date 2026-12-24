/**
 * Applications as a table: the newest ones on an overview, and the officer's whole list, which can be sorted. On a phone
 * the cells of a row stand below each other. Safari has been known to forget that such a table is one, so the roles say
 * it again.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { ApplicationBadge } from "@/components/status-badge";
import { nextSort, type SortColumn } from "@/lib/application-list";
import type { ApplicationStatus } from "@/lib/application-state";
import { BRANCH_LABEL, type Branch } from "@/lib/branches";
import { formatDate, formatInr } from "@/lib/format";
import type { ApplicationSort } from "@/lib/validation";

export type ApplicationRow = {
  id: string;
  title: string;
  companyName: string;
  /** Not for the student, whose applications they all are. */
  studentName?: string;
  /** YYYY-MM-DD */
  appliedOn: string;
  status: ApplicationStatus;
  // The rest is shown on the officer's whole list only.
  branch?: string | null;
  cgpa?: number | null;
  offer?: { offerPackage: number } | null;
};

/** For the whole list: how it is sorted now, and the address that sorts it another way. */
type Sorting = { now: ApplicationSort; href: (sort: ApplicationSort) => string };

const CELL = "text-sm max-sm:order-1 sm:px-3";
const OWN_LINE = "max-sm:w-full";

export function ApplicationTable({
  rows,
  statusTestId,
  sorting,
}: {
  rows: ApplicationRow[];
  statusTestId?: string;
  sorting?: Sorting;
}) {
  const withStudent = rows.some((a) => a.studentName !== undefined);
  return (
    <table role="table" className="w-full text-left max-sm:block">
      {/* Dates and statuses stay on one line, so a long title is what gives way. */}
      <thead role="rowgroup" className="text-sm whitespace-nowrap text-muted max-sm:sr-only">
        <tr role="row" className="border-b border-border">
          <Head column="job" sorting={sorting} className="pr-3 pl-6">
            Job
          </Head>
          {withStudent && (
            <Head column="student" sorting={sorting}>
              Student
            </Head>
          )}
          {sorting && (
            <Head column="cgpa" sorting={sorting}>
              CGPA
            </Head>
          )}
          <Head column="applied" sorting={sorting}>
            Applied
          </Head>
          <Head column="status" sorting={sorting} className="pr-6 pl-3">
            Status
          </Head>
        </tr>
      </thead>
      <tbody role="rowgroup" className="divide-y divide-border max-sm:block">
        {rows.map((a) => (
          <tr
            key={a.id}
            role="row"
            className="transition-colors duration-150 hover:bg-background max-sm:flex max-sm:flex-wrap max-sm:justify-between max-sm:gap-x-4 max-sm:px-4 max-sm:py-3"
          >
            <th
              role="rowheader"
              scope="row"
              className="font-normal max-sm:flex-1 max-sm:basis-32 sm:py-3 sm:pr-3 sm:pl-6"
            >
              <span className="block font-semibold">{a.title}</span>{" "}
              <span className="block text-sm text-muted">{a.companyName}</span>
            </th>
            {withStudent && (
              <td role="cell" className={`${CELL} ${OWN_LINE} sm:min-w-36`}>
                {a.studentName}
                {sorting && (
                  <>
                    <span className="sm:hidden">, </span>
                    <span className="text-muted sm:block">
                      {a.branch ? (BRANCH_LABEL[a.branch as Branch] ?? a.branch) : "No branch"}
                    </span>
                  </>
                )}
              </td>
            )}
            {sorting && (
              <td role="cell" className={CELL}>
                {/* The headings are out of sight on a phone. */}
                <span className="text-muted sm:hidden">CGPA </span>
                {a.cgpa ?? "not given"}
              </td>
            )}
            <td role="cell" className={`${CELL} ${sorting ? "" : OWN_LINE} text-muted sm:whitespace-nowrap`}>
              <span className="sm:hidden">Applied on </span>
              {formatDate(a.appliedOn)}
            </td>
            <td role="cell" className="sm:pr-6 sm:pl-3 sm:whitespace-nowrap">
              <ApplicationBadge status={a.status} testId={statusTestId} />
              {sorting && a.offer && (
                <>
                  {" "}
                  <span className="mt-1 block text-sm text-muted">{formatInr(a.offer.offerPackage)} a year</span>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A column's heading. Where the list can be sorted, it is a link, and shows if the list is sorted by it. */
function Head({
  column,
  sorting,
  className = "px-3",
  children,
}: {
  column: SortColumn;
  sorting: Sorting | undefined;
  className?: string;
  children: ReactNode;
}) {
  const sorted = sorting?.now === column ? "ascending" : sorting?.now === `-${column}` ? "descending" : undefined;
  return (
    <th role="columnheader" scope="col" aria-sort={sorted} className={`py-2 font-medium ${className}`}>
      {sorting ? (
        <Link
          href={sorting.href(nextSort(column, sorting.now))}
          scroll={false}
          className={`group -mx-2 inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors duration-150 hover:bg-subtle hover:text-foreground ${sorted ? "text-foreground" : ""}`}
        >
          <span className="sr-only">Sort by </span>
          {children}
          <Icon
            name="chevron"
            className={`size-3.5 transition-[rotate,opacity] duration-200 ${sorted === "ascending" ? "-rotate-90" : "rotate-90"} ${sorted ? "" : "opacity-30 group-hover:opacity-70 group-focus-visible:opacity-70"}`}
          />
        </Link>
      ) : (
        children
      )}
    </th>
  );
}
