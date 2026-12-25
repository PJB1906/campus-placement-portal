/**
 * Applications as a table: the newest ones on an overview, and the officer's whole list, which can be sorted and says
 * more about each. In a narrow window the cells of a row stand below each other. Safari has been known to forget that
 * such a table is one, so the roles say it again.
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

export function ApplicationTable({
  rows,
  statusTestId,
  sorting,
}: {
  rows: ApplicationRow[];
  statusTestId?: string;
  sorting?: Sorting;
}) {
  const wholeList = sorting !== undefined;
  const withStudent = rows.some((a) => a.studentName !== undefined);
  return (
    <table role="table" className="w-full text-left max-md:block">
      {/* Dates and statuses stay on one line, so a long title is what gives way. */}
      <thead role="rowgroup" className="text-sm whitespace-nowrap text-muted max-md:sr-only">
        <tr role="row" className="border-b border-border">
          <Head column="job" sorting={sorting} className="pr-3 pl-6">
            Job
          </Head>
          {/* It can't be sorted by: a demo has one student, so nothing would move. */}
          {withStudent && <Head>Student</Head>}
          <Head column="applied" sorting={sorting}>
            Applied
          </Head>
          <Head column="status" sorting={sorting} className="pr-6 pl-3">
            Status
          </Head>
        </tr>
      </thead>
      <tbody role="rowgroup" className="divide-y divide-border max-md:block">
        {rows.map((a) => (
          <tr
            key={a.id}
            role="row"
            className="transition-colors duration-150 hover:bg-background max-md:flex max-md:flex-wrap max-md:justify-between max-md:gap-x-4 max-md:px-4 max-md:py-3 sm:max-md:px-6"
          >
            <th
              role="rowheader"
              scope="row"
              className="font-normal max-md:flex-1 max-md:basis-40 md:py-3 md:pr-3 md:pl-6"
            >
              <span className="block font-semibold">{a.title}</span>{" "}
              <span className="block text-sm text-muted">{a.companyName}</span>
            </th>
            {withStudent && (
              <td role="cell" className="text-sm max-md:order-1 max-md:w-full md:min-w-36 md:px-3">
                {a.studentName}
                {wholeList && (
                  <>
                    <span className="md:hidden">, </span>
                    <span className="text-muted md:block">
                      {a.branch ? (BRANCH_LABEL[a.branch as Branch] ?? a.branch) : "No branch"}, CGPA{" "}
                      {a.cgpa ?? "not given"}
                    </span>
                  </>
                )}
              </td>
            )}
            <td role="cell" className="text-sm text-muted max-md:order-1 max-md:w-full md:px-3 md:whitespace-nowrap">
              {/* Its heading is out of sight in a narrow window. */}
              <span className="md:hidden">Applied on </span>
              {formatDate(a.appliedOn)}
            </td>
            <td role="cell" className="md:pr-6 md:pl-3 md:whitespace-nowrap">
              <ApplicationBadge status={a.status} testId={statusTestId} />
              {wholeList && a.offer && (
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

/** A column's heading. Where the list can be sorted by it, it is a link, and shows if that is how it is sorted now. */
function Head({
  column,
  sorting,
  className = "px-3",
  children,
}: {
  column?: SortColumn;
  sorting?: Sorting;
  className?: string;
  children: ReactNode;
}) {
  if (!column || !sorting) {
    return (
      <th role="columnheader" scope="col" className={`py-2 font-medium ${className}`}>
        {children}
      </th>
    );
  }
  const sorted = sorting.now === column ? "ascending" : sorting.now === `-${column}` ? "descending" : undefined;
  return (
    <th role="columnheader" scope="col" aria-sort={sorted} className={`py-2 font-medium ${className}`}>
      <Link
        href={sorting.href(nextSort(column, sorting.now))}
        scroll={false}
        className={`group -mx-2 inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors duration-150 hover:bg-subtle hover:text-foreground max-md:hidden ${sorted ? "text-foreground" : ""}`}
      >
        <span className="sr-only">Sort by </span>
        {children}
        <Icon
          name="chevron"
          className={`size-3.5 transition-[rotate,opacity] duration-200 ${sorted === "ascending" ? "-rotate-90" : "rotate-90"} ${sorted ? "" : "opacity-30 group-hover:opacity-70 group-focus-visible:opacity-70"}`}
        />
      </Link>
      {/* In a narrow window the headings are only read out. A link would lead the keyboard to something unseen. */}
      <span className="md:hidden">{children}</span>
    </th>
  );
}
