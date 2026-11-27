/**
 * The officer's placement report for their own college (PR 6.1, D21), worked out from the records
 * every time (PLAN section 4): no counters are stored. Limited to the officer's own demo college
 * and their own world (D16). The page and the CSV both come from `collegeReport`, so they agree.
 *
 * - A registered student is a student profile at the college. They are placed once they have at
 *   least one accepted offer.
 * - Placement rate = placed / registered, overall and by graduation year.
 * - Package statistics come from accepted offers on drives at the college, by the student's branch,
 *   by company and by drive.
 *
 * Reconciliation check `placed_count_differs` (scripts/lib/reconcile.ts) counts placed students a
 * second, independent way (from the accepted offers' drives) and flags any college where they differ.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import type { Actor } from "@/lib/auth/action-core";
import { toCsv } from "@/lib/csv-out";
import { packageStats, placementRate, type PackageStats } from "@/lib/report-math";

export type YearRow = { gradYear: number | null; registered: number; placed: number; rate: number | null };
export type PackageRow = { group: string } & PackageStats;

export type CollegeReport = {
  students: number;
  placed: number;
  rate: number | null;
  /** By graduation year, oldest first; students with no profile details last ("year not given"). */
  byYear: YearRow[];
  /** Each sorted by group name; empty when there are no accepted offers. */
  byBranch: PackageRow[];
  byCompany: PackageRow[];
  byDrive: PackageRow[];
};

function groupStats(entries: { group: string; amount: number }[]): PackageRow[] {
  const groups = new Map<string, number[]>();
  for (const e of entries) groups.set(e.group, [...(groups.get(e.group) ?? []), e.amount]);
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, amounts]) => ({ group, ...packageStats(amounts)! }));
}

/** The report for the officer's college; null for any other role. */
export async function collegeReport(db: PrismaClient, actor: Actor): Promise<CollegeReport | null> {
  if (actor.role !== "OFFICER" || !actor.collegeId) return null;
  const college = { id: actor.collegeId, kind: "DEMO" as const, ownerAuthUserId: actor.authUserId };

  const [students, offers] = await Promise.all([
    db.profile.findMany({
      where: { role: "STUDENT", authUserId: actor.authUserId, collegeId: actor.collegeId, college },
      select: {
        studentDetail: { select: { gradYear: true } },
        applications: { where: { offer: { status: "ACCEPTED" } }, select: { id: true }, take: 1 },
      },
    }),
    db.offer.findMany({
      where: {
        status: "ACCEPTED",
        application: {
          drive: { collegeId: actor.collegeId, college, job: { company: { ownerAuthUserId: actor.authUserId } } },
        },
      },
      select: {
        package: true,
        application: {
          select: {
            student: { select: { studentDetail: { select: { branch: true } } } },
            drive: { select: { job: { select: { title: true, company: { select: { name: true } } } } } },
          },
        },
      },
    }),
  ]);

  const years = new Map<number | null, { registered: number; placed: number }>();
  for (const s of students) {
    const year = s.studentDetail?.gradYear ?? null;
    const row = years.get(year) ?? { registered: 0, placed: 0 };
    row.registered++;
    if (s.applications.length > 0) row.placed++;
    years.set(year, row);
  }
  const byYear = [...years.entries()]
    .sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity))
    .map(([gradYear, r]) => ({ gradYear, ...r, rate: placementRate(r.placed, r.registered) }));
  const placed = byYear.reduce((sum, r) => sum + r.placed, 0);

  const entries = offers.map((o) => ({
    amount: o.package.toNumber(),
    branch: o.application.student.studentDetail?.branch ?? "Not given",
    company: o.application.drive.job.company.name,
    drive: `${o.application.drive.job.title} at ${o.application.drive.job.company.name}`,
  }));
  return {
    students: students.length,
    placed,
    rate: placementRate(placed, students.length),
    byYear,
    byBranch: groupStats(entries.map((e) => ({ group: e.branch, amount: e.amount }))),
    byCompany: groupStats(entries.map((e) => ({ group: e.company, amount: e.amount }))),
    byDrive: groupStats(entries.map((e) => ({ group: e.drive, amount: e.amount }))),
  };
}

const CSV_HEADER = [
  "Section",
  "Group",
  "Students",
  "Placed",
  "Placement rate (%)",
  "Accepted offers",
  "Lowest package",
  "Median package",
  "Average package",
  "Highest package",
];

/** The report as CSV: figures only, no names, emails or ids. */
export function reportCsv(report: CollegeReport): string {
  const packages = (section: string, rows: PackageRow[]) =>
    rows.map((r) => [section, r.group, null, null, null, r.offers, r.min, r.median, r.mean, r.max]);
  return toCsv(CSV_HEADER, [
    ...report.byYear.map((r) => [
      "Graduation year",
      r.gradYear === null ? "Not given" : String(r.gradYear),
      r.registered,
      r.placed,
      r.rate,
      null,
      null,
      null,
      null,
      null,
    ]),
    ...packages("Branch", report.byBranch),
    ...packages("Company", report.byCompany),
    ...packages("Drive", report.byDrive),
  ]);
}
