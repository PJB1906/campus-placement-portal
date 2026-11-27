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
 * The placed count is student-side (students registered here with an accepted offer); the package
 * statistics are drive-side (accepted offers on drives here). They agree because a student can only
 * apply to drives at their own college (eligibility, D18). Reconciliation check
 * `placed_count_differs` (scripts/lib/reconcile.ts) compares the two sides for every college, and an
 * integration test checks this function's placed count against the drive side.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import type { Actor } from "@/lib/auth/action-core";
import { toCsv } from "@/lib/csv-out";
import { packageStats, placementRate, type PackageStats } from "@/lib/report-math";

/** Every year row has at least one student, so its rate is always a number. */
export type YearRow = { gradYear: number | null; registered: number; placed: number; rate: number };
export type PackageRow = { key: string; group: string } & PackageStats;

export type CollegeReport = {
  students: number;
  placed: number;
  /** Null only when no students are registered. */
  rate: number | null;
  /** By graduation year, oldest first; students with no profile details last ("year not given"). */
  byYear: YearRow[];
  /** Each sorted by group name; empty when there are no accepted offers. */
  byBranch: PackageRow[];
  byCompany: PackageRow[];
  byDrive: PackageRow[];
};

/**
 * Groups by `key` (an id where there is one, so two drives with the same job title stay apart) and
 * labels each group with `label`; sorted by label.
 */
export function groupStats(entries: { key: string; label: string; amount: number }[]): PackageRow[] {
  const groups = new Map<string, { label: string; amounts: number[] }>();
  for (const e of entries) {
    const group = groups.get(e.key) ?? { label: e.label, amounts: [] };
    group.amounts.push(e.amount);
    groups.set(e.key, group);
  }
  return [...groups.entries()]
    .sort(([ka, a], [kb, b]) => a.label.localeCompare(b.label) || ka.localeCompare(kb))
    .map(([key, g]) => ({ key, group: g.label, ...packageStats(g.amounts)! }));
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
            drive: {
              select: { id: true, job: { select: { title: true, company: { select: { id: true, name: true } } } } },
            },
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
    .map(([gradYear, r]) => ({ gradYear, ...r, rate: placementRate(r.placed, r.registered)! }));
  const placed = byYear.reduce((sum, r) => sum + r.placed, 0);

  const entries = offers.map((o) => {
    const { drive } = o.application;
    return {
      amount: o.package.toNumber(),
      branch: o.application.student.studentDetail?.branch ?? "Not given",
      company: drive.job.company,
      drive: { id: drive.id, label: `${drive.job.title} at ${drive.job.company.name}` },
    };
  });
  return {
    students: students.length,
    placed,
    rate: placementRate(placed, students.length),
    byYear,
    byBranch: groupStats(entries.map((e) => ({ key: e.branch, label: e.branch, amount: e.amount }))),
    byCompany: groupStats(entries.map((e) => ({ key: e.company.id, label: e.company.name, amount: e.amount }))),
    byDrive: groupStats(entries.map((e) => ({ key: e.drive.id, label: e.drive.label, amount: e.amount }))),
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
