import type { Metadata } from "next";
import { Fragment, Suspense } from "react";
import { DayChart } from "@/components/day-chart";
import { Disclosure, Disclosures } from "@/components/disclosure";
import { BarList, HeroFigure } from "@/components/figures";
import { CARD, Empty, Loading, PageHeader, Section } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { formatCount, formatDate } from "@/lib/format";
import { TOP_ROUTES, USAGE_WINDOW_DAYS, usageReport } from "@/lib/usage-report";

export const metadata: Metadata = { title: "Usage" };

export default function OfficerUsagePage() {
  return (
    <>
      <PageHeader title="Usage">How the whole site is used, every visitor&apos;s demo together.</PageHeader>
      <Suspense fallback={<Loading />}>
        <Usage />
      </Suspense>
    </>
  );
}

const ROLE_LABEL = { STUDENT: "Students", RECRUITER: "Recruiters", OFFICER: "Placement officers" } as const;

const events = (n: number) => (n === 1 ? "1 event" : `${formatCount(n)} events`);

async function Usage() {
  const actor = await requireActor("OFFICER");
  const report = await usageReport(getPrisma(), actor);
  if (!report) return null;

  return (
    <>
      <HeroFigure value={formatCount(report.total)} testId="usage-total">
        {report.total === 1 ? "event" : "events"} in the last {USAGE_WINDOW_DAYS} days
      </HeroFigure>

      <Section title="Events per day">
        <div className={`${CARD} flex flex-col gap-6 p-4 sm:p-6`}>
          <DayChart days={report.byDay.map((d) => ({ day: d.day, count: d.events })).reverse()} label={events} />
          <Disclosures>
            <Disclosure label="Show the days as a table">
              <table className="w-full max-w-sm">
                <thead className="text-left text-sm text-muted">
                  <tr className="border-b border-border">
                    <th scope="col" className="py-2 pr-4 font-medium">
                      Day
                    </th>
                    <th scope="col" className="py-2 text-right font-medium">
                      Events
                    </th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {report.byDay.map((d) => (
                    <tr key={d.day} className="border-b border-border last:border-0">
                      <td className="py-2 pr-4">{formatDate(d.day)}</td>
                      <td className="py-2 text-right">{formatCount(d.events)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Disclosure>
          </Disclosures>
        </div>
      </Section>

      <Section title="Events per role">
        <div className={`${CARD} p-4 sm:p-6`}>
          <BarList
            full={report.total}
            rows={report.byRole.map((r) => ({
              key: r.role ?? "none",
              label: r.role ? ROLE_LABEL[r.role] : "Not logged in",
              amount: r.events,
              value: events(r.events),
            }))}
          />
        </div>
      </Section>

      <Section
        title="Top routes"
        intro={
          <>
            The {TOP_ROUTES} most visited pages. A page with an id in its address is shown as its pattern, for example{" "}
            <code>/recruiter/jobs/[id]</code>; <code>other</code> is any page not on the list.
          </>
        }
      >
        {report.topRoutes.length === 0 ? (
          <Empty icon="pulse">No events recorded in the last {USAGE_WINDOW_DAYS} days.</Empty>
        ) : (
          <div className={`${CARD} p-4 sm:p-6`}>
            <BarList
              full={report.total}
              rows={report.topRoutes.map((r) => ({
                key: r.route,
                label: <Route path={r.route} />,
                amount: r.events,
                value: events(r.events),
              }))}
            />
          </div>
        )}
      </Section>

      <Section title="About these counts">
        <div className="flex max-w-prose flex-col gap-3 text-muted">
          <p>
            These counts cover the whole site, every visitor&apos;s demo together, not just yours. An event holds only
            its name, the role in use, the page, the time and a one-way hash of a random visit cookie. It never holds a
            name, an email or an id, and this page never shows the hash.
          </p>
          <p>
            Anyone can send page views, so treat the numbers as a demo, not as audited figures. Days are India&apos;s
            calendar days. Worked out from the stored events each time you open this page.
          </p>
        </div>
      </Section>
    </>
  );
}

/** A page's address. Where it doesn't fit on one line, it goes on after a slash and not in the middle of a word. */
function Route({ path }: { path: string }) {
  return (
    <code>
      {path.split(/(?<=\/)/).map((part, i) => (
        <Fragment key={i}>
          {part}
          <wbr />
        </Fragment>
      ))}
    </code>
  );
}
