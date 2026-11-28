import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { cohortSummary, listBenchmarks, safeLink, type BenchmarkYear } from "@/lib/benchmarks-view";
import { getPrisma } from "@/lib/db";
import { formatInr } from "@/lib/format";

/** Public and read only: real, sourced figures (D9, D14). Nothing here is simulated. */
export const metadata: Metadata = { title: "Benchmarks" };

export default function BenchmarksPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Benchmarks</h1>
      <Link href="/" className="self-start underline">
        Back to the home page
      </Link>
      <p>
        Real placement figures, for comparison with the demo. Every figure shows the year it is for and links to the
        document it comes from. The demo&apos;s own colleges and records are made up and never appear here.
      </p>

      <section aria-labelledby="how-heading" className="flex flex-col gap-2">
        <h2 id="how-heading" className="text-lg font-semibold">
          How these figures were checked
        </h2>
        <p>
          Each NIRF figure was extracted twice, independently, from the institute&apos;s published NIRF data, by
          automated extraction rather than by a person. Only figures where both extractions gave the same value are
          shown. A few that the second extraction flagged, for example a table row split across two pages, were then
          read again against the source document. Unless an institute says otherwise below, the figures have not yet
          been checked against the sources by a person, so please check the linked source before relying on any of them.
        </p>
      </section>

      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Figures />
      </Suspense>
    </main>
  );
}

const value = (n: number | null, show: (n: number) => string) => (n === null ? "not published" : show(n));

function YearRow({ row }: { row: BenchmarkYear }) {
  return (
    <li className="flex flex-col gap-1 rounded border border-zinc-300 p-3 dark:border-zinc-700">
      <span className="font-medium">Graduating year {row.year}</span>
      <span>
        Graduating: {value(row.graduating, String)} · Placed: {value(row.placed, String)} · Median salary:{" "}
        {value(row.medianSalary, (n) => `${formatInr(n)} a year`)}
      </span>
      {row.sources.map((s) => (
        <span key={`${s.url}-${s.page}-${s.tableRef}`} className="text-sm text-zinc-700 dark:text-zinc-300">
          Source:{" "}
          {safeLink(s.url) ? (
            <a href={safeLink(s.url)!} className="underline" rel="noopener noreferrer" target="_blank">
              NIRF {s.nirfYear} submission (opens in a new tab)
            </a>
          ) : (
            <>NIRF {s.nirfYear} submission</>
          )}
          , page {s.page}, {s.tableRef}
        </span>
      ))}
    </li>
  );
}

async function Figures() {
  const [institutes, cohort] = await Promise.all([listBenchmarks(getPrisma()), cohortSummary(getPrisma())]);
  return (
    <>
      <section aria-labelledby="nirf-heading" className="flex flex-col gap-4">
        <h2 id="nirf-heading" className="text-lg font-semibold">
          NIRF placement figures
        </h2>
        {institutes.length === 0 ? (
          <p>No benchmark figures are loaded in this database.</p>
        ) : (
          institutes.map((inst) => (
            <div key={inst.institute} className="flex flex-col gap-3">
              <h3 className="font-semibold">{inst.institute}</h3>
              <p className="text-sm">
                {inst.checkedByPerson
                  ? "Also checked against the sources by a person."
                  : "Not yet checked against the sources by a person."}
              </p>
              {inst.programmes.map((p) => (
                <div key={p.programme} className="flex flex-col gap-2">
                  <h4 className="font-medium">{p.programme}</h4>
                  <ul className="flex flex-col gap-2">
                    {p.years.map((row) => (
                      <YearRow key={row.year} row={row} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))
        )}
      </section>

      <section aria-labelledby="cohort-heading" className="flex flex-col gap-2">
        <h2 id="cohort-heading" className="text-lg font-semibold">
          Anonymised dataset cohort
        </h2>
        {cohort === null ? (
          <p>The dataset cohort is not loaded in this database.</p>
        ) : (
          <>
            <p>
              {cohort.name}: a public, anonymised dataset of MBA students. It does not say which college it comes from,
              so no college is named.
            </p>
            <p>
              {cohort.placed} of {cohort.records} records placed ({cohort.rate}%)
              {cohort.medianSalary !== null &&
                `; median salary of those placed ${formatInr(cohort.medianSalary)} a year`}
              .
            </p>
            {safeLink(cohort.sourceUrl) && (
              <a
                href={safeLink(cohort.sourceUrl)!}
                className="self-start text-sm underline"
                rel="noopener noreferrer"
                target="_blank"
              >
                Dataset source (opens in a new tab)
              </a>
            )}
          </>
        )}
      </section>
    </>
  );
}
