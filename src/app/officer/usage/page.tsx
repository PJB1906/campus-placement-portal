import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AreaHeader } from "@/components/area-header";
import { Bar } from "@/components/bar";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { TOP_ROUTES, USAGE_WINDOW_DAYS, usageReport } from "@/lib/usage-report";

export const metadata: Metadata = { title: "Usage" };

export default function OfficerUsagePage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Usage</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Usage />
      </Suspense>
    </main>
  );
}

const ROLE_LABEL = { STUDENT: "Students", RECRUITER: "Recruiters", OFFICER: "Placement officers" } as const;

const events = (n: number) => (n === 1 ? "1 event" : `${n} events`);

async function Usage() {
  const actor = await requireActor("OFFICER");
  const report = await usageReport(getPrisma(), actor);
  if (!report) return null;

  const busiestDay = Math.max(...report.byDay.map((d) => d.events), 1);
  const busiestRole = Math.max(...report.byRole.map((r) => r.events), 1);
  const busiestRoute = Math.max(...report.topRoutes.map((r) => r.events), 1);

  return (
    <>
      <AreaHeader actor={actor} />
      <Link href="/officer" className="self-start underline">
        Back to your college
      </Link>

      <section aria-labelledby="about-heading" className="flex flex-col gap-2 text-sm">
        <h2 id="about-heading" className="text-lg font-semibold">
          About these counts
        </h2>
        <p>
          These counts cover the whole site, every visitor&apos;s demo world together, not just your demo world. An
          event holds only its name, the role in use, the page, the time and a one-way hash of a random visit cookie. It
          never holds a name, an email or an id, and this page never shows the hash.
        </p>
        <p>
          Anyone can send page views, so treat the numbers as a demo, not as audited figures. Days are India&apos;s
          calendar days. Worked out from the stored events each time you open this page.
        </p>
      </section>

      <p data-testid="usage-total" className="text-lg">
        {events(report.total)} in the last {USAGE_WINDOW_DAYS} days
      </p>

      <section aria-labelledby="per-day-heading" className="flex flex-col gap-3">
        <h2 id="per-day-heading" className="text-lg font-semibold">
          Events per day
        </h2>
        <ul className="flex flex-col gap-2">
          {report.byDay.map((d) => (
            <li key={d.day} className="flex flex-col gap-1">
              <span>
                {formatDate(d.day)}: {events(d.events)}
              </span>
              <Bar share={d.events / busiestDay} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="per-role-heading" className="flex flex-col gap-3">
        <h2 id="per-role-heading" className="text-lg font-semibold">
          Events per role
        </h2>
        <ul className="flex flex-col gap-2">
          {report.byRole.map((r) => (
            <li key={r.role ?? "none"} className="flex flex-col gap-1">
              <span>
                {r.role ? ROLE_LABEL[r.role] : "No role chosen yet"}: {events(r.events)}
              </span>
              <Bar share={r.events / busiestRole} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="routes-heading" className="flex flex-col gap-3">
        <h2 id="routes-heading" className="text-lg font-semibold">
          Top routes
        </h2>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          The {TOP_ROUTES} most visited pages. A page with an id in its address is shown as its pattern, for example{" "}
          <span className="font-mono">/recruiter/jobs/[id]</span>; <span className="font-mono">other</span> is any page
          not on the list.
        </p>
        {report.topRoutes.length === 0 ? (
          <p>No events recorded in the last {USAGE_WINDOW_DAYS} days.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {report.topRoutes.map((r) => (
              <li key={r.route} className="flex flex-col gap-1">
                <span>
                  <span className="font-mono">{r.route}</span>: {events(r.events)}
                </span>
                <Bar share={r.events / busiestRoute} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
