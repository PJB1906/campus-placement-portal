// The officer's reports and CSV export (PR 6.1, D21) against a database built from the real
// migrations. Records reach each status through the real functions. One visitor holds at most one
// student, so a world's report covers one student; the statistics over many offers are unit-tested.
// All data is synthetic.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import { runReconciliation } from "../../scripts/lib/reconcile";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { drive as makeDrive, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));

const { changeStage, makeOffer } = await import("@/lib/demo/applications");
const { saveStudentDetail } = await import("@/lib/demo/students");
const { acceptOffer, applyToDrive, declineOffer } = await import("@/lib/demo/student-applications");
const { collegeReport, reportCsv } = await import("@/lib/reports");
const exportRoute = await import("@/app/officer/reports/export/route");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const YEAR = gradYearRange().from + 1;
const PROFILE = { branch: "CSE", gradYear: YEAR, cgpa: 8, skills: ["Python"] };
const JOINING = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);

async function student(): Promise<Visitor> {
  const v = await makeVisitor(prisma);
  await saveStudentDetail(prisma, v.STUDENT, PROFILE);
  return v;
}

/** An application taken to an open offer of `amount` on a new drive for a job titled `title`. */
async function offered(v: Visitor, title: string, amount: number): Promise<string> {
  const driveId = await makeDrive(prisma, v, { title });
  await applyToDrive(prisma, v.STUDENT, { driveId });
  const { id } = await prisma.application.findUniqueOrThrow({
    where: { driveId_studentId: { driveId, studentId: v.STUDENT.profileId } },
  });
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "SHORTLISTED" });
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "INTERVIEWED" });
  await makeOffer(prisma, v.RECRUITER, { applicationId: id, offerPackage: amount, joiningDate: JOINING });
  return id;
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  current.prisma = prisma;
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

beforeEach(() => {
  current.actor = null;
});

describe("the college report", () => {
  it("counts a registered student with no profile details under 'year not given', unplaced", async () => {
    const v = await makeVisitor(prisma);
    expect(await collegeReport(prisma, v.OFFICER)).toEqual({
      students: 1,
      placed: 0,
      rate: 0,
      byYear: [{ gradYear: null, registered: 1, placed: 0, rate: 0 }],
      byBranch: [],
      byCompany: [],
      byDrive: [],
    });
  });

  it("counts a student placed once they accept an offer, with its package by branch, company and drive", async () => {
    const v = await student();
    const id = await offered(v, "Backend Engineer", 800000);
    await offered(v, "Data Analyst", 700000); // left open: not counted
    const before = await collegeReport(prisma, v.OFFICER);
    expect([before?.placed, before?.byBranch]).toEqual([0, []]);

    await acceptOffer(prisma, v.STUDENT, { applicationId: id });
    const { driveId } = await prisma.application.findUniqueOrThrow({ where: { id } });
    const stats = { offers: 1, min: 800000, median: 800000, mean: 800000, max: 800000 };
    expect(await collegeReport(prisma, v.OFFICER)).toEqual({
      students: 1,
      placed: 1,
      rate: 100,
      byYear: [{ gradYear: YEAR, registered: 1, placed: 1, rate: 100 }],
      byBranch: [{ key: "CSE", group: "CSE", ...stats }],
      byCompany: [{ key: v.RECRUITER.companyId!, group: "Example Labs", ...stats }],
      byDrive: [{ key: driveId, group: "Backend Engineer at Example Labs", ...stats }],
    });
  });

  it("doesn't count a declined offer", async () => {
    const v = await student();
    const id = await offered(v, "Backend Engineer", 800000);
    await declineOffer(prisma, v.STUDENT, { applicationId: id });
    const report = await collegeReport(prisma, v.OFFICER);
    expect([report?.placed, report?.byCompany]).toEqual([0, []]);
  });

  it("leaves out other visitors' worlds", async () => {
    const v = await student();
    const other = await student();
    await acceptOffer(prisma, other.STUDENT, { applicationId: await offered(other, "Their Role", 900000) });
    const report = await collegeReport(prisma, v.OFFICER);
    expect([report?.students, report?.placed, report?.byDrive]).toEqual([1, 0, []]);
  });

  it.each(["STUDENT", "RECRUITER"] as const)("is null for the same world's %s", async (role) => {
    const v = await student();
    expect(await collegeReport(prisma, v[role])).toBeNull();
  });
});

describe("the CSV", () => {
  it("holds the same figures as the report, and no names, emails or ids", async () => {
    const v = await student();
    await acceptOffer(prisma, v.STUDENT, { applicationId: await offered(v, "Backend Engineer", 800000) });
    const csv = reportCsv((await collegeReport(prisma, v.OFFICER))!);
    expect(csv.split("\r\n")).toEqual([
      "Section,Group,Students,Placed,Placement rate (%),Accepted offers,Lowest package,Median package,Average package,Highest package",
      `Graduation year,${YEAR},1,1,100,,,,,`,
      "Branch,CSE,,,,1,800000,800000,800000,800000",
      "Company,Example Labs,,,,1,800000,800000,800000,800000",
      "Drive,Backend Engineer at Example Labs,,,,1,800000,800000,800000,800000",
      "",
    ]);
    expect(csv).not.toMatch(/Test Student|@|[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  it("is served to the officer as a download", async () => {
    const v = await student();
    current.actor = v.OFFICER;
    const res = await exportRoute.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="placement-report.csv"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.text()).startsWith("Section,Group,")).toBe(true);
  });

  it.each(["STUDENT", "RECRUITER"] as const)("is refused to a %s", async (role) => {
    const v = await student();
    current.actor = v[role];
    const res = await exportRoute.GET();
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("Your current role can't do that.");
  });

  it("is refused when nobody is signed in", async () => {
    current.actor = null;
    expect((await exportRoute.GET()).status).toBe(403);
  });
});

describe("reconciliation check 1: placed in the report = students with an accepted offer", () => {
  it("the report's placed count equals the drive-side count the check compares it with", async () => {
    const v = await student();
    await offered(v, "Open Role", 700000);
    expect((await collegeReport(prisma, v.OFFICER))?.placed).toBe(0);
    await acceptOffer(prisma, v.STUDENT, { applicationId: await offered(v, "Backend Engineer", 800000) });
    const { rows } = await db.client.query<{ n: number }>(
      `select count(distinct a.student_id)::int as n
       from offer o join application a on a.id = o.application_id join drive d on d.id = a.drive_id
       where o.status = 'ACCEPTED' and d.college_id = $1`,
      [v.collegeId],
    );
    expect((await collegeReport(prisma, v.OFFICER))?.placed).toBe(rows[0]!.n);
    expect(rows[0]!.n).toBe(1);
  });

  it("passes on records made through the app", async () => {
    const v = await student();
    await acceptOffer(prisma, v.STUDENT, { applicationId: await offered(v, "Backend Engineer", 800000) });
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it("flags a college whose placed count disagrees, with a readable message", async () => {
    const v = await student();
    await acceptOffer(prisma, v.STUDENT, { applicationId: await offered(v, "Backend Engineer", 800000) });
    // A defect: the placed student's profile now points at another college, so the report for the
    // college of the drive no longer counts them.
    const other = await makeVisitor(prisma);
    await db.client.query(`update profile set college_id = $1 where id = $2`, [other.collegeId, v.STUDENT.profileId]);
    const problems = await runReconciliation(db.client);
    expect(problems.filter((p) => p.check_name === "placed_count_differs")).toEqual(
      [
        {
          check_name: "placed_count_differs",
          entity_id: v.collegeId,
          detail: "the report counts 0 placed students but 1 student has an accepted offer at this college's drives",
        },
        {
          check_name: "placed_count_differs",
          entity_id: other.collegeId,
          detail: "the report counts 1 placed student but 0 students have an accepted offer at this college's drives",
        },
      ].sort((a, b) => a.entity_id.localeCompare(b.entity_id)),
    );
    // Put it back, so later checks of this database stay clean.
    await db.client.query(`update profile set college_id = $1 where id = $2`, [v.collegeId, v.STUDENT.profileId]);
    expect(await runReconciliation(db.client)).toEqual([]);
  });
});
