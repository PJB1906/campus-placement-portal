import type { Metadata } from "next";
import { Suspense } from "react";
import { BUTTON } from "@/components/button-style";
import { Bar, BarList, HeroFigure } from "@/components/figures";
import { Icon } from "@/components/icons";
import { CARD, Empty, Loading, PageHeader, Section } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { BRANCH_LABEL, type Branch } from "@/lib/branches";
import { getPrisma } from "@/lib/db";
import { formatInr } from "@/lib/format";
import { collegeReport, type PackageRow } from "@/lib/reports";

export const metadata: Metadata = { title: "Reports" };

export default function OfficerReportsPage() {
  return (
    <>
      <PageHeader title="Reports">
        Worked out from your college&apos;s records each time you open this page. A student counts as placed once they
        accept an offer.
      </PageHeader>
      <Suspense fallback={<Loading />}>
        <Reports />
      </Suspense>
    </>
  );
}

const students = (n: number) => (n === 1 ? "1 student" : `${n} students`);

async function Reports() {
  const actor = await requireActor("OFFICER");
  const report = await collegeReport(getPrisma(), actor);
  if (!report) return null;
  const byBranch = report.byBranch.map((r) => ({ ...r, group: BRANCH_LABEL[r.group as Branch] ?? r.group }));

  return (
    <>
      {/* A plain link, not next/link: it downloads a file. */}
      <a href="/officer/reports/export" download className={`self-start ${BUTTON.secondary}`}>
        <Icon name="download" />
        Download as CSV
      </a>

      <Section title="Placement rate">
        {report.students === 0 ? (
          <Empty icon="user">No students have registered at your college yet.</Empty>
        ) : (
          <div className={`${CARD} flex flex-col gap-6 p-4 sm:p-6`}>
            <HeroFigure value={`${report.rate}%`}>
              {report.placed} of {students(report.students)} placed
            </HeroFigure>
            <BarList
              full={100}
              rows={report.byYear.map((r) => ({
                key: String(r.gradYear),
                label: (
                  <>
                    {r.gradYear === null ? "Graduation year not given" : `Graduating ${r.gradYear}`}{" "}
                    <span className="text-sm text-muted">
                      ({r.placed} of {students(r.registered)})
                    </span>
                  </>
                ),
                amount: r.rate,
                value: `${r.rate}%`,
              }))}
            />
          </div>
        )}
      </Section>

      <Packages title="Packages by branch" rows={byBranch} />
      <Packages title="Packages by company" rows={report.byCompany} />
      <Packages title="Packages by drive" rows={report.byDrive} />
    </>
  );
}

/** Accepted offers in groups. The bars compare the medians, so a single group has none. */
function Packages({ title, rows }: { title: string; rows: PackageRow[] }) {
  const highest = Math.max(...rows.map((r) => r.median));
  return (
    <Section title={title} intro={rows.length > 0 && "What the accepted offers pay a year."}>
      {rows.length === 0 ? (
        <Empty icon="rupee">No accepted offers yet.</Empty>
      ) : (
        <ul className={`${CARD} divide-y divide-border`}>
          {rows.map((r) => (
            <li key={r.key} className="flex flex-col gap-3 p-4 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h3 className="min-w-0 text-lg">{r.group}</h3>
                <p className="text-sm text-muted">
                  {r.offers === 1 ? "1 accepted offer" : `${r.offers} accepted offers`}
                </p>
              </div>
              {rows.length > 1 && <Bar share={r.median / highest} />}
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
                {[
                  { name: "Median", amount: r.median },
                  { name: "Lowest", amount: r.min },
                  { name: "Average", amount: r.mean },
                  { name: "Highest", amount: r.max },
                ].map((f) => (
                  <div key={f.name}>
                    <dt className="text-sm text-muted">{f.name}</dt>{" "}
                    <dd className="font-semibold">{formatInr(f.amount)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
