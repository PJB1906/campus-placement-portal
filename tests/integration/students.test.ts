// Student profile and the eligible-drives list (PR 4.1, D18) against a database built from the real
// migrations. Drive approval is Phase 5, so drives are approved by a direct update; applications go
// through the real apply flow (PR 4.2). The real exported action is called as every role; only the
// request plumbing is replaced. Each test makes its own visitors, so tests don't depend on each
// other. All data is synthetic.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { DomainError } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange } from "@/lib/validation";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { drive as makeDrive, JOB, strayRequests, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { getStudentProfile, listStudentDrives, saveStudentDetail } = await import("@/lib/demo/students");
const { applyToDrive } = await import("@/lib/demo/student-applications");
const actions = await import("@/app/actions/students");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

/** A graduation year always inside today's range, so the tests don't expire. */
const YEAR = gradYearRange().from + 1;
const PROFILE = { branch: "CSE", gradYear: YEAR, cgpa: 8, skills: ["Python", "SQL"] };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  return data;
}
const IDLE = { status: "idle" } as const;
const REFUSED = { status: "error", message: "Your current role can't do that." };
const NOTHING = { count: 0, reasons: [] };

async function expectDomainError(promise: Promise<unknown>, message: RegExp) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toThrow(message);
}

const visitor = () => makeVisitor(prisma);
const drive = (v: Visitor, job: Partial<typeof JOB> = {}, status?: Parameters<typeof makeDrive>[3]) =>
  makeDrive(prisma, v, job, status);

/** Applies through the real apply flow (PR 4.2) and returns the application's id. */
async function apply(v: Visitor, driveId: string): Promise<string> {
  await applyToDrive(prisma, v.STUDENT, { driveId });
  const app = await prisma.application.findUniqueOrThrow({
    where: { driveId_studentId: { driveId, studentId: v.STUDENT.profileId } },
  });
  return app.id;
}

const titles = async (v: Visitor, filters = {}) =>
  (await listStudentDrives(prisma, v.STUDENT, filters)).eligible.map((d) => d.title).sort();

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

describe("the student profile", () => {
  it("starts empty, and is saved for the student's own profile only", async () => {
    const [one, two] = [await visitor(), await visitor()];
    expect(await getStudentProfile(prisma, one.STUDENT)).toEqual({ detail: null, locked: false });
    expect(await saveStudentDetail(prisma, one.STUDENT, PROFILE)).toEqual({ status: "ok", message: "Profile saved." });
    expect(await getStudentProfile(prisma, one.STUDENT)).toEqual({ detail: PROFILE, locked: false });
    expect(await prisma.studentDetail.count({ where: { profileId: two.STUDENT.profileId } })).toBe(0);
  });

  it("audits which fields changed, never their values, and skips saves that change nothing", async () => {
    const v = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    await saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, cgpa: 8.4, skills: ["Rust"] });
    await saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, cgpa: 8.4, skills: ["Rust"] });
    const audits = await prisma.auditLog.findMany({
      where: { entity: "student_detail", entityId: v.STUDENT.profileId },
    });
    // Two rows, not three; compared without order, as two saves can share a timestamp.
    expect(audits).toHaveLength(2);
    expect(audits.map((a) => a.details)).toEqual(
      expect.arrayContaining([{ fields: ["branch", "gradYear", "cgpa", "skills"] }, { fields: ["cgpa", "skills"] }]),
    );
    expect(JSON.stringify(audits.map((a) => a.details))).not.toMatch(/8\.4|Rust|CSE/);
  });

  it("locks branch and CGPA once the student has applied, but not the year or skills", async () => {
    const v = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    await apply(v, await drive(v));
    expect((await getStudentProfile(prisma, v.STUDENT)).locked).toBe(true);

    for (const change of [{ branch: "IT" }, { cgpa: 9.5 }]) {
      await expectDomainError(saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, ...change }), /locked/);
    }
    await saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, gradYear: YEAR + 1, skills: ["Go"] });
    expect((await getStudentProfile(prisma, v.STUDENT)).detail).toEqual({
      ...PROFILE,
      gradYear: YEAR + 1,
      skills: ["Go"],
    });
  });

  it("keeps a saved graduation year that has since left the range, but refuses a new one outside it", async () => {
    const v = await visitor();
    const { from, to } = gradYearRange();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    // As if the profile was saved years ago, when this year was still in range.
    await prisma.studentDetail.update({ where: { profileId: v.STUDENT.profileId }, data: { gradYear: from - 3 } });
    await saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, gradYear: from - 3, skills: ["Go"] });
    expect((await getStudentProfile(prisma, v.STUDENT)).detail?.gradYear).toBe(from - 3);

    for (const year of [from - 2, to + 1]) {
      await expectDomainError(
        saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, gradYear: year }),
        new RegExp(`from ${from} to ${to}`),
      );
    }
    const fresh = await visitor();
    // A first save is a new year too.
    await expectDomainError(saveStudentDetail(prisma, fresh.STUDENT, { ...PROFILE, gradYear: from - 2 }), /from/);
  });
});

describe("the drives list", () => {
  it("asks for a complete profile first, without counting drives", async () => {
    const v = await visitor();
    await drive(v);
    await drive(v, { title: "Not Approved Yet" }, "REQUESTED");
    expect(await listStudentDrives(prisma, v.STUDENT, {})).toEqual({
      profileComplete: false,
      placed: false,
      eligible: [],
      ineligible: NOTHING,
      waiting: 0,
    });
  });

  it("shows approved drives the student is eligible for, and counts the others with what they need", async () => {
    const v = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    await drive(v);
    await drive(v, { title: "Open To All", branches: [] });
    await drive(v, { title: "High Bar", minCgpa: 9 });
    await drive(v, { title: "Managers Only", branches: ["MBA"] });
    await drive(v, { title: "Not Approved Yet" }, "REQUESTED");
    await drive(v, { title: "Turned Down" }, "REJECTED");
    await drive(v, { title: "Already Closed" }, "CLOSED");

    const list = await listStudentDrives(prisma, v.STUDENT, {});
    expect(list.eligible.map((d) => d.title).sort()).toEqual(["Graduate Engineer", "Open To All"]);
    expect(list.ineligible).toEqual({ count: 2, reasons: ["CGPA_TOO_LOW", "BRANCH_NOT_ALLOWED"] });
    expect(list.eligible.find((d) => d.title === "Open To All")).toMatchObject({
      companyName: "Example Labs",
      description: JOB.description,
      location: "Pune",
      minPackage: 600000,
      maxPackage: 900000,
      branches: [],
    });
  });

  it("counts the drives that wait for approval, and only those at the student's college", async () => {
    const v = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    await strayRequests(prisma, v);
    expect((await listStudentDrives(prisma, v.STUDENT, {})).waiting).toBe(0);

    await drive(v, {}, "REQUESTED");
    await drive(v, { title: "Second Role" }, "REQUESTED");
    for (const status of ["APPROVED", "REJECTED", "CLOSED"] as const) await drive(v, {}, status);
    expect((await listStudentDrives(prisma, v.STUDENT, {})).waiting).toBe(2);
    // The count is about the college, so filters don't change it.
    expect((await listStudentDrives(prisma, v.STUDENT, { title: "nothing like this" })).waiting).toBe(2);
  });

  it("never shows another visitor's drives", async () => {
    const [one, two] = [await visitor(), await visitor()];
    await saveStudentDetail(prisma, one.STUDENT, PROFILE);
    await saveStudentDetail(prisma, two.STUDENT, PROFILE);
    await drive(one, { title: "First Visitor Role" });
    await drive(two, { title: "Second Visitor Role" });
    expect(await titles(one)).toEqual(["First Visitor Role"]);
    expect(await titles(two)).toEqual(["Second Visitor Role"]);
  });

  it("filters by title, location and minimum package", async () => {
    const v = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    await drive(v, { title: "Data Analyst", location: "Bengaluru (hybrid)", minPackage: 400000, maxPackage: 500000 });
    await drive(v, { title: "Backend Engineer", location: "Pune", minPackage: 800000, maxPackage: 1200000 });
    expect(await titles(v, { title: "engineer" })).toEqual(["Backend Engineer"]);
    expect(await titles(v, { location: "bengaluru" })).toEqual(["Data Analyst"]);
    // A job qualifies when it can pay at least the amount: its maximum reaches it.
    expect(await titles(v, { minPackage: 1000000 })).toEqual(["Backend Engineer"]);
    expect(await titles(v, { minPackage: 500000 })).toEqual(["Backend Engineer", "Data Analyst"]);
    expect(await titles(v, { minPackage: 500001 })).toEqual(["Backend Engineer"]);
    expect(await titles(v, { title: "analyst", location: "pune" })).toEqual([]);
  });

  it("shows nothing to apply to once the student has accepted an offer, without counting drives", async () => {
    const v = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    const applicationId = await apply(v, await drive(v, { title: "Accepted Role" }));
    await drive(v, { title: "Another Role" });
    await drive(v, { title: "Not Approved Yet" }, "REQUESTED");
    // An accepted offer (PR 4.3 writes the events too; the list only looks at the offer).
    await prisma.$transaction([
      prisma.application.update({ where: { id: applicationId }, data: { status: "ACCEPTED" } }),
      prisma.offer.create({
        data: { applicationId, package: 700000, joiningDate: new Date("2027-07-01"), status: "ACCEPTED" },
      }),
    ]);
    const list = await listStudentDrives(prisma, v.STUDENT, {});
    expect(list).toEqual({ profileComplete: true, placed: true, eligible: [], ineligible: NOTHING, waiting: 0 });
  });
});

describe("the real profile action", () => {
  const fields = { branch: "IT", gradYear: String(YEAR), cgpa: "7.5", skills: "Java, Spring" };

  it.each(["RECRUITER", "OFFICER"] as const)("refuses a %s and writes nothing", async (role) => {
    const v = await visitor();
    current.actor = v[role];
    const before = await prisma.studentDetail.count();
    expect(await actions.saveStudentDetailAction(IDLE, form(fields))).toEqual(REFUSED);
    expect(await prisma.studentDetail.count()).toBe(before);
  });

  it("saves the student's profile, and explains bad input without writing", async () => {
    const v = await visitor();
    current.actor = v.STUDENT;
    expect(await actions.saveStudentDetailAction(IDLE, form(fields))).toEqual({
      status: "ok",
      message: "Profile saved.",
    });
    expect((await getStudentProfile(prisma, v.STUDENT)).detail).toEqual({
      branch: "IT",
      gradYear: YEAR,
      cgpa: 7.5,
      skills: ["Java", "Spring"],
    });
    const bad = await actions.saveStudentDetailAction(IDLE, form({ ...fields, cgpa: "11", branch: "" }));
    expect(bad.status === "error" && Object.keys(bad.fieldErrors ?? {}).sort()).toEqual(["branch", "cgpa"]);
    const outOfRange = await actions.saveStudentDetailAction(IDLE, form({ ...fields, gradYear: String(YEAR + 10) }));
    expect(outOfRange).toMatchObject({
      status: "error",
      message: expect.stringMatching(/^Choose a graduation year from/),
    });
    expect((await getStudentProfile(prisma, v.STUDENT)).detail).toMatchObject({ cgpa: 7.5, gradYear: YEAR });
  });
});
