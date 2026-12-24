/**
 * How many applications there are in each status, on the overviews of the officer and the recruiter. The way to an
 * accepted offer is always shown whole; the ways an application can end early, only once one has.
 */
import Link from "next/link";
import { TEXT_LINK } from "@/components/button-style";
import { BarList } from "@/components/figures";
import { Panel } from "@/components/page-parts";
import { APPLICATION_STATUSES, STAGES, totalOf, type StatusCounts } from "@/lib/application-state";
import { APPLICATION_STATUS_LABEL } from "@/lib/format";

export function ByStatus({
  title,
  counts,
  listHref,
}: {
  title: string;
  counts: StatusCounts;
  /** A page that can list the applications of one status. */
  listHref?: string;
}) {
  const statuses = APPLICATION_STATUSES.filter((s) => STAGES.includes(s) || counts[s]);
  return (
    <Panel title={title} icon="bars" warm>
      <BarList
        full={totalOf(counts)}
        rows={statuses.map((s) => ({
          key: s,
          label: listHref ? (
            <Link href={`${listHref}?status=${s}`} className={TEXT_LINK}>
              {APPLICATION_STATUS_LABEL[s]}
            </Link>
          ) : (
            APPLICATION_STATUS_LABEL[s]
          ),
          amount: counts[s] ?? 0,
          value: String(counts[s] ?? 0),
        }))}
      />
    </Panel>
  );
}
