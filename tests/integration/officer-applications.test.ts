// The officer's table of applications at their college (PR 5.2, D20) against a database built from the
// real migrations. Applications reach each status through the real functions. Each test makes its own
// visitors. All data is synthetic.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { drive as makeDrive, JOB, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";

const { changeStage, makeOffer } = await import("@/lib/demo/applications");
const { APPLICATIONS_A_PAGE, countCollegeApplications, listCollegeApplications } =
  await import("@/lib/demo/officer-applications");
const { saveStudentDetail } = await import("@/lib/demo/students");
const { acceptOffer, applyToDrive } = await import("@/lib/demo/student-applications");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const PROFILE = { branch: "CSE", gradYear: gradYearRange().from + 1, cgpa: 8.25, skills: ["Python"] };
const JOINING = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);

async function student(profile: Partial<typeof PROFILE> = {}): Promise<Visitor> {
  const v = await makeVisitor(prisma);
  await saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, ...profile });
  return v;
}

/** Applies to a new approved drive for a job titled `title`; returns the application id. */
async function applied(v: Visitor, title: string): Promise<string> {
  const driveId = await makeDrive(prisma, v, { title } satisfies Partial<typeof JOB>);
  await applyToDrive(prisma, v.STUDENT, { driveId });
  const app = await prisma.application.findUniqueOrThrow({
    where: { driveId_studentId: { driveId, studentId: v.STUDENT.profileId } },
  });
  return app.id;
}

async function offered(v: Visitor, title: string): Promise<string> {
  const id = await applied(v, title);
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "SHORTLISTED" });
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "INTERVIEWED" });
  await makeOffer(prisma, v.RECRUITER, { applicationId: id, offerPackage: 800000, joiningDate: JOINING });
  return id;
}

/** A world with an accepted offer, a shortlisted application and a plain one, oldest first. */
async function busyWorld() {
  const v = await student();
  const accepted = await offered(v, "Backend Engineer");
  const shortlisted = await applied(v, "Data Analyst");
  await changeStage(prisma, v.RECRUITER, { applicationId: shortlisted, to: "SHORTLISTED" });
  const plain = await applied(v, "Graduate Engineer");
  // Last: once placed, the student can't apply to more drives (D18).
  await acceptOffer(prisma, v.STUDENT, { applicationId: accepted });
  return { v, accepted, shortlisted, plain };
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

const NOTHING = { rows: [], total: 0, page: 1, pages: 1 };

describe("the college's applications", () => {
  it("lists every application at the officer's college, newest first, with the student and any offer", async () => {
    const started = todayInIndia();
    const { v, accepted, shortlisted, plain } = await busyWorld();
    const today = expect.toBeOneOf([started, todayInIndia()]);

    const result = await listCollegeApplications(prisma, v.OFFICER, {});
    expect(result.total).toBe(3);
    expect(result.rows.map((r) => r.id)).toEqual([plain, shortlisted, accepted]);
    expect(result.rows[2]).toEqual({
      id: accepted,
      studentName: "Test Student",
      branch: "CSE",
      cgpa: 8.25,
      title: "Backend Engineer",
      companyName: "Example Labs",
      status: "ACCEPTED",
      appliedOn: today,
      offer: { offerPackage: 800000 },
    });
    expect(result.rows[0]).toMatchObject({ status: "APPLIED", offer: null });
  });

  it("shows nothing from another visitor's world", async () => {
    const { v } = await busyWorld();
    const other = await student();
    await applied(other, "Someone Else's Role");
    expect((await listCollegeApplications(prisma, v.OFFICER, {})).total).toBe(3);
    expect((await listCollegeApplications(prisma, other.OFFICER, {})).rows.map((r) => r.title)).toEqual([
      "Someone Else's Role",
    ]);
  });

  it.each(["STUDENT", "RECRUITER"] as const)("is empty for the same world's %s", async (role) => {
    const { v } = await busyWorld();
    expect(await listCollegeApplications(prisma, v[role], {})).toEqual(NOTHING);
  });

  it("is empty for an officer whose college has no applications", async () => {
    const v = await student();
    expect(await listCollegeApplications(prisma, v.OFFICER, {})).toEqual(NOTHING);
  });
});

describe("the counts by status", () => {
  it("cover every application at the officer's college", async () => {
    const { v } = await busyWorld();
    expect(await countCollegeApplications(prisma, v.OFFICER)).toEqual({ ACCEPTED: 1, SHORTLISTED: 1, APPLIED: 1 });
    await applied(await student(), "Someone Else's Role");
    expect(await countCollegeApplications(prisma, v.OFFICER)).toEqual({ ACCEPTED: 1, SHORTLISTED: 1, APPLIED: 1 });
  });

  it("are empty for a college with no applications, and for the same world's other roles", async () => {
    expect(await countCollegeApplications(prisma, (await student()).OFFICER)).toEqual({});
    const { v } = await busyWorld();
    for (const role of ["STUDENT", "RECRUITER"] as const) {
      expect(await countCollegeApplications(prisma, v[role]), role).toEqual({});
    }
  });
});

describe("the filters", () => {
  it("filter by status", async () => {
    const { v, shortlisted } = await busyWorld();
    const result = await listCollegeApplications(prisma, v.OFFICER, { status: "SHORTLISTED" });
    expect(result.rows.map((r) => r.id)).toEqual([shortlisted]);
    expect(result.total).toBe(1);
  });

  it("filter by words of the job title or company, ignoring case", async () => {
    const { v, accepted, plain } = await busyWorld();
    const titles = await listCollegeApplications(prisma, v.OFFICER, { title: "engineer" });
    expect(titles.rows.map((r) => r.id)).toEqual([plain, accepted]);
    expect((await listCollegeApplications(prisma, v.OFFICER, { company: "example" })).total).toBe(3);
    expect((await listCollegeApplications(prisma, v.OFFICER, { company: "Other Corp" })).total).toBe(0);
  });

  it("filter by the student's branch", async () => {
    const { v } = await busyWorld();
    expect((await listCollegeApplications(prisma, v.OFFICER, { branch: "CSE" })).total).toBe(3);
    expect((await listCollegeApplications(prisma, v.OFFICER, { branch: "MBA" })).total).toBe(0);
  });

  it("combine", async () => {
    const { v, accepted } = await busyWorld();
    const result = await listCollegeApplications(prisma, v.OFFICER, {
      status: "ACCEPTED",
      title: "Engineer",
      company: "Labs",
      branch: "CSE",
    });
    expect(result.rows.map((r) => r.id)).toEqual([accepted]);
  });
});

describe("the order", () => {
  it.each([
    ["-applied", ["Graduate Engineer", "Data Analyst", "Backend Engineer"]],
    ["applied", ["Backend Engineer", "Data Analyst", "Graduate Engineer"]],
    ["job", ["Backend Engineer", "Data Analyst", "Graduate Engineer"]],
    ["-job", ["Graduate Engineer", "Data Analyst", "Backend Engineer"]],
    // In the order of the stages: applied, shortlisted, accepted.
    ["status", ["Graduate Engineer", "Data Analyst", "Backend Engineer"]],
    ["-status", ["Backend Engineer", "Data Analyst", "Graduate Engineer"]],
  ] as const)("by %s", async (sort, titles) => {
    const { v } = await busyWorld();
    const { rows } = await listCollegeApplications(prisma, v.OFFICER, {}, { sort });
    expect(rows.map((r) => r.title)).toEqual(titles);
  });
});

it("puts the newest first among equals, whichever way the list is sorted", async () => {
  const v = await student();
  const older = await applied(v, "Graduate Engineer");
  const newer = await applied(v, "Graduate Engineer");
  for (const sort of ["job", "-job", "status", "-status"] as const) {
    const { rows } = await listCollegeApplications(prisma, v.OFFICER, {}, { sort });
    expect(
      rows.map((r) => r.id),
      sort,
    ).toEqual([newer, older]);
  }
});

describe("the pages", () => {
  it("hold 20 applications each (tested with smaller ones below)", () => {
    expect(APPLICATIONS_A_PAGE).toBe(20);
  });

  it("split the list without losing or repeating one, and count all of it", async () => {
    const { v, plain, shortlisted, accepted } = await busyWorld();
    const page = (n: number) => listCollegeApplications(prisma, v.OFFICER, {}, { page: n, size: 2 });
    const [first, second] = [await page(1), await page(2)];
    expect(first).toMatchObject({ total: 3, page: 1, pages: 2 });
    expect(second).toMatchObject({ total: 3, page: 2, pages: 2 });
    expect([...first.rows, ...second.rows].map((r) => r.id)).toEqual([plain, shortlisted, accepted]);
  });

  it("end with the last one: a link to a later page shows that", async () => {
    const { v, accepted } = await busyWorld();
    const result = await listCollegeApplications(prisma, v.OFFICER, {}, { page: 9, size: 2 });
    expect(result).toMatchObject({ total: 3, page: 2, pages: 2 });
    expect(result.rows.map((r) => r.id)).toEqual([accepted]);
  });
});
