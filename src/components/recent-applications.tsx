/** The newest applications, on the overviews of the officer and the student. */
import Link from "next/link";
import { ApplicationTable, type ApplicationRow } from "@/components/application-table";
import { TEXT_LINK } from "@/components/button-style";
import { Panel } from "@/components/page-parts";

/** How many of them an overview shows. */
export const RECENT = 5;

/** `rows` are all applications the page has, newest first. */
export function RecentApplications({
  rows,
  allHref,
  whenEmpty,
}: {
  rows: ApplicationRow[];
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
      <ApplicationTable rows={rows.slice(0, RECENT)} statusTestId="recent-status" />
    </Panel>
  );
}
