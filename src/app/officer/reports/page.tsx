import type { Metadata } from "next";
import { Suspense } from "react";
import { BUTTON } from "@/components/button-style";
import { Bar, BarList, Ring } from "@/components/figures";
import { Icon, type IconName } from "@/components/icons";
import { Loading } from "@/components/loading";
import { AreaHeader, Panel } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { BRANCH_LABEL, type Branch } from "@/lib/branches";
import { getPrisma } from "@/lib/db";
import { formatInr } from "@/lib/format";
import { collegeReport, type PackageRow } from "@/lib/reports";

export const metadata: Metadata = { title: "Reports" };

export default function OfficerReportsPage() {
  return (
    <>
      <AreaHeader title="Reports">
        Worked out from your college&apos;s records each time you open this page. A student counts as placed once they
        accept an offer.
      </AreaHeader>
      <Suspense fallback={<Loading shape="panels" />}>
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
      <div>
        <a href="/officer/reports/export" download className={BUTTON.secondary}>
          <Icon name="download" />
          Download as CSV
        </a>
      </div>

      <Panel title="Placement rate" icon="cap">
        {report.rate === null ? (
          <p className="text-muted">No students have registered at your college yet.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-12 gap-y-6">
            <Ring percent={report.rate}>
              {report.placed} of {students(report.students)} placed
            </Ring>
            <div className="min-w-[min(16rem,100%)] flex-1">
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
          </div>
        )}
      </Panel>

      <Packages title="Packages by branch" icon="cap" rows={byBranch} />
      <Packages title="Packages by company" icon="building" rows={report.byCompany} />
      <Packages title="Packages by drive" icon="calendar" rows={report.byDrive} />
    </>
  );
}

/** Accepted offers in groups. The bars compare the medians, so a single group has none. */
function Packages({ title, icon, rows }: { title: string; icon: IconName; rows: PackageRow[] }) {
  const highest = Math.max(...rows.map((r) => r.median));
  return (
    <Panel title={title} icon={icon} edgeToEdge>
      {rows.length === 0 ? (
        <p className="p-4 text-muted sm:p-6">No accepted offers yet.</p>
      ) : (
        <ul className="divide-y divide-border">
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
                    <dd className="font-semibold">
                      {formatInr(f.amount)} <span className="text-sm font-normal text-muted">a year</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
