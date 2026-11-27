import Link from "next/link";
import { Suspense } from "react";
import { AreaHeader } from "@/components/area-header";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { formatInr } from "@/lib/format";
import { collegeReport, type PackageRow } from "@/lib/reports";

export default function OfficerReportsPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12 sm:px-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Reports</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <Reports />
      </Suspense>
    </main>
  );
}

const students = (n: number) => (n === 1 ? "1 student" : `${n} students`);
const percent = (rate: number | null) => (rate === null ? "no students" : `${rate}%`);

/** A plain bar: the number is always written beside it, so the bar only helps the eye. */
function Bar({ share }: { share: number }) {
  return (
    <div aria-hidden="true" className="h-2 w-full rounded bg-zinc-200 dark:bg-zinc-800">
      <div className="h-2 rounded bg-zinc-700 dark:bg-zinc-300" style={{ width: `${Math.round(share * 100)}%` }} />
    </div>
  );
}

async function Reports() {
  const actor = await requireActor("OFFICER");
  const report = await collegeReport(getPrisma(), actor);
  if (!report) return null;

  return (
    <>
      <AreaHeader actor={actor} />
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/officer" className="underline">
          Back to your college
        </Link>
        {/* A plain link, not next/link: it downloads a file. */}
        <a href="/officer/reports/export" download className="underline">
          Download as CSV
        </a>
      </div>
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        Worked out from your college&apos;s records each time you open this page. A student counts as placed once they
        accept an offer.
      </p>

      <section aria-labelledby="rate-heading" className="flex flex-col gap-3">
        <h2 id="rate-heading" className="text-lg font-semibold">
          Placement rate
        </h2>
        {report.students === 0 ? (
          <p>No students have registered at your college yet.</p>
        ) : (
          <>
            <p>
              {report.placed} of {students(report.students)} placed ({percent(report.rate)})
            </p>
            <ul className="flex flex-col gap-2">
              {report.byYear.map((r) => (
                <li key={r.gradYear ?? "none"} className="flex flex-col gap-1">
                  <span>
                    {r.gradYear === null ? "Graduation year not given" : `Graduating ${r.gradYear}`}: {r.placed} of{" "}
                    {students(r.registered)} placed ({percent(r.rate)})
                  </span>
                  <Bar share={(r.rate ?? 0) / 100} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <PackageSection heading="Packages by branch" rows={report.byBranch} />
      <PackageSection heading="Packages by company" rows={report.byCompany} />
      <PackageSection heading="Packages by drive" rows={report.byDrive} />
    </>
  );
}

function PackageSection({ heading, rows }: { heading: string; rows: PackageRow[] }) {
  const id = heading.toLowerCase().replace(/\s+/g, "-");
  const top = Math.max(...rows.map((r) => r.max), 1);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {heading}
      </h2>
      {rows.length === 0 ? (
        <p>No accepted offers yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.group} className="flex flex-col gap-1">
              <span className="font-medium">{r.group}</span>
              <span className="text-sm text-zinc-700 dark:text-zinc-300">
                {r.offers === 1 ? "1 accepted offer" : `${r.offers} accepted offers`} · Lowest {formatInr(r.min)} ·
                Median {formatInr(r.median)} · Average {formatInr(r.mean)} · Highest {formatInr(r.max)} a year
              </span>
              <Bar share={r.median / top} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
