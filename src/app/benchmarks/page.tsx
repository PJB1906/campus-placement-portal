import type { Metadata } from "next";
import { Suspense } from "react";
import { TEXT_LINK } from "@/components/button-style";
import { Icon } from "@/components/icons";
import { Loading } from "@/components/loading";
import { CARD, Empty, PageHeader, Panel, Section } from "@/components/page-parts";
import { PublicPage } from "@/components/public-page";
import { cohortSummary, listBenchmarks, safeLink, type BenchmarkYear } from "@/lib/benchmarks-view";
import { getPrisma } from "@/lib/db";
import { formatCount, formatInr } from "@/lib/format";

export const metadata: Metadata = { title: "Benchmarks" };

/** Public and read only: real, sourced figures (D9, D14). Nothing here is simulated. */
export default function BenchmarksPage() {
  return (
    <PublicPage>
      <PageHeader title="Benchmarks">
        Real placement figures, for comparison with the demo. Every figure shows the year it is for and links to the
        document it comes from. The demo&apos;s own colleges and records are made up and never appear here.
      </PageHeader>

      <Panel title="How these figures were checked" icon="shield">
        <p className="max-w-prose">
          Each NIRF figure was extracted twice, independently, from the institute&apos;s published NIRF data, by
          automated extraction rather than by a person. Only figures where both extractions gave the same value are
          shown. A few that the second extraction flagged, for example a table row split across two pages, were then
          read again against the source document. Unless an institute says otherwise below, the figures have not yet
          been checked against the sources by a person, so please check the linked source before relying on any of them.
        </p>
      </Panel>

      <Suspense fallback={<Loading shape="panels" />}>
        <Figures />
      </Suspense>
    </PublicPage>
  );
}

/** One figure of one year. `data-figure` marks a published value for the check of the live site. */
function Figure({
  name,
  value,
  show = formatCount,
}: {
  name: string;
  value: number | null;
  show?: (n: number) => string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-sm text-muted">{name}</dt>{" "}
      {value === null ? (
        <dd className="text-sm text-muted">not published</dd>
      ) : (
        <dd data-figure="" className="text-right font-semibold">
          {show(value)}
        </dd>
      )}
    </div>
  );
}

function Year({ row }: { row: BenchmarkYear }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg bg-subtle p-4">
      <p className="font-medium">Graduating year {row.year}</p>
      <dl className="flex flex-col gap-1">
        <Figure name="Graduating" value={row.graduating} />
        <Figure name="Placed" value={row.placed} />
        <Figure name="Median salary" value={row.medianSalary} show={(n) => `${formatInr(n)} a year`} />
      </dl>
      {row.sources.map((s) => (
        <p key={`${s.url}-${s.page}-${s.tableRef}`} className="mt-auto text-sm text-muted">
          Source:{" "}
          {safeLink(s.url) ? (
            <a href={safeLink(s.url)!} className={`inline ${TEXT_LINK}`} rel="noopener noreferrer" target="_blank">
              NIRF {s.nirfYear} submission (opens in a new tab)
            </a>
          ) : (
            <>NIRF {s.nirfYear} submission</>
          )}
          , page {s.page}, {s.tableRef}
        </p>
      ))}
    </li>
  );
}

async function Figures() {
  const [institutes, cohort] = await Promise.all([listBenchmarks(getPrisma()), cohortSummary(getPrisma())]);
  return (
    <>
      <Section title="NIRF placement figures" icon="bars">
        {institutes.length === 0 ? (
          <Empty icon="bars">No benchmark figures are loaded in this database.</Empty>
        ) : (
          institutes.map((inst) => (
            <article
              key={inst.institute}
              aria-label={inst.institute}
              className={`${CARD} flex flex-col gap-5 p-4 sm:p-6`}
            >
              <div className="flex flex-col gap-1">
                <h3 className="text-lg">{inst.institute}</h3>
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Icon name={inst.checkedByPerson ? "check" : "alert"} className="size-4" />
                  {inst.checkedByPerson
                    ? "Also checked against the sources by a person."
                    : "Not yet checked against the sources by a person."}
                </p>
              </div>
              {inst.programmes.map((p) => (
                <div key={p.programme} className="flex flex-col gap-3">
                  <h4 className="font-medium">{p.programme}</h4>
                  <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {p.years.map((row) => (
                      <Year key={row.year} row={row} />
                    ))}
                  </ul>
                </div>
              ))}
            </article>
          ))
        )}
      </Section>

      <Panel title="Anonymised dataset cohort" icon="cap">
        {cohort === null ? (
          <p>The dataset cohort is not loaded in this database.</p>
        ) : (
          <>
            <p className="max-w-prose">
              {cohort.name}: a public, anonymised dataset of MBA students. It does not say which college it comes from,
              so no college is named.
            </p>
            <p className="font-medium">
              {cohort.placed} of {cohort.records} records placed ({cohort.rate}%)
              {cohort.medianSalary !== null &&
                `; median salary of those placed ${formatInr(cohort.medianSalary)} a year`}
              .
            </p>
            {safeLink(cohort.sourceUrl) && (
              <a
                href={safeLink(cohort.sourceUrl)!}
                className={`inline-flex items-center gap-2 self-start ${TEXT_LINK}`}
                rel="noopener noreferrer"
                target="_blank"
              >
                Dataset source (opens in a new tab)
                <Icon name="external" className="size-4" />
              </a>
            )}
          </>
        )}
      </Panel>
    </>
  );
}
