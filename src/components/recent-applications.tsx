/**
 * The newest applications, on the overviews of the officer and the student. On a phone the cells of a row stand below
 * each other. Safari has been known to forget that such a table is one, so the roles say it again.
 */
import Link from "next/link";
import { TEXT_LINK } from "@/components/button-style";
import { Panel } from "@/components/page-parts";
import { ApplicationBadge } from "@/components/status-badge";
import type { ApplicationStatus } from "@/lib/application-state";
import { formatDate } from "@/lib/format";

/** How many of them an overview shows. */
export const RECENT = 5;

type Row = {
  id: string;
  title: string;
  companyName: string;
  /** Not for the student, whose applications they all are. */
  studentName?: string;
  /** YYYY-MM-DD */
  appliedOn: string;
  status: ApplicationStatus;
};

/** `rows` are all applications the page has, newest first. */
export function RecentApplications({
  rows,
  allHref,
  whenEmpty,
}: {
  rows: Row[];
  allHref: string;
  /** What has to happen before there is one. */
  whenEmpty: string;
}) {
  if (rows.length === 0) {
    return (
      <Panel title="Recent applications" icon="checklist">
        <p className="text-muted">No applications yet. {whenEmpty}</p>
      </Panel>
    );
  }
  const withStudent = rows.some((a) => a.studentName !== undefined);
  return (
    <Panel
      title="Recent applications"
      icon="checklist"
      edgeToEdge
      action={
        <Link href={allHref} className={`text-sm font-medium ${TEXT_LINK}`}>
          View all<span className="sr-only"> applications</span>
        </Link>
      }
    >
      <table role="table" className="w-full text-left max-sm:block">
        {/* Dates and statuses stay on one line, so a long title is what gives way. */}
        <thead role="rowgroup" className="text-sm whitespace-nowrap text-muted max-sm:sr-only">
          <tr role="row" className="border-b border-border">
            <th role="columnheader" scope="col" className="py-2 pr-3 pl-6 font-medium">
              Job
            </th>
            {withStudent && (
              <th role="columnheader" scope="col" className="px-3 py-2 font-medium">
                Student
              </th>
            )}
            <th role="columnheader" scope="col" className="px-3 py-2 font-medium">
              Applied
            </th>
            <th role="columnheader" scope="col" className="py-2 pr-6 pl-3 font-medium">
              Status
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className="divide-y divide-border max-sm:block">
          {rows.slice(0, RECENT).map((a) => (
            <tr
              key={a.id}
              role="row"
              className="max-sm:flex max-sm:flex-wrap max-sm:justify-between max-sm:gap-x-4 max-sm:px-4 max-sm:py-3"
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
                <td role="cell" className="text-sm max-sm:order-1 max-sm:w-full sm:min-w-36 sm:px-3">
                  {a.studentName}
                </td>
              )}
              <td role="cell" className="text-sm text-muted max-sm:order-1 max-sm:w-full sm:px-3 sm:whitespace-nowrap">
                {/* Its heading is out of sight on a phone. */}
                <span className="sm:hidden">Applied on </span>
                {formatDate(a.appliedOn)}
              </td>
              <td role="cell" className="sm:pr-6 sm:pl-3 sm:whitespace-nowrap">
                <ApplicationBadge status={a.status} testId="recent-status" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
