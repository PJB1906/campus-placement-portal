// Student profile and the eligible-drives list (PR 4.1, D18) against a database built from the real
// migrations. Drive approval is Phase 5 and applying is PR 4.2, so both are written directly here
// (an application with its APPLIED event, as the apply flow will write it). The real exported action
// is called as every role; only the request plumbing is replaced. All data is synthetic.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import type { Actor } from "@/lib/auth/action-core";
import { DomainError } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { createOfficer, createRecruiter, createStudent, listWorldColleges, loadActor } =
  await import("@/lib/demo/world");
const { createJob, requestDrives } = await import("@/lib/demo/jobs");
const { getStudentProfile, listStudentDrives, saveStudentDetail } = await import("@/lib/demo/students");
const actions = await import("@/app/actions/students");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

type Who = "asha" | "bala" | "chitra";
const ids: Record<Who, string> = { asha: randomUUID(), bala: randomUUID(), chitra: randomUUID() };
const actor = {} as Record<Who, Record<"STUDENT" | "RECRUITER" | "OFFICER", Actor>>;
const collegeOf = {} as Record<Who, string>;

const PROFILE = { branch: "CSE", gradYear: 2027, cgpa: 8, skills: ["Python", "SQL"] };
const JOB = {
  title: "Graduate Engineer",
  description: "Build and test backend services.",
  location: "Pune",
  minPackage: 600000,
  maxPackage: 900000,
  minCgpa: 7,
  branches: ["CSE", "IT"],
};

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  return data;
}
const IDLE = { status: "idle" } as const;
const REFUSED = { status: "error", message: "Your current role can't do that." };

async function expectDomainError(promise: Promise<unknown>, message: RegExp) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toThrow(message);
}

/** A job of `who`'s company with one drive at their college, in the given state. */
async function drive(
  who: Who,
  job: Partial<typeof JOB> = {},
  status: "REQUESTED" | "APPROVED" | "REJECTED" | "CLOSED" = "APPROVED",
): Promise<{ jobId: string; driveId: string }> {
  const jobId = await createJob(prisma, actor[who].RECRUITER, { ...JOB, ...job });
  await requestDrives(prisma, actor[who].RECRUITER, { jobId, collegeIds: [collegeOf[who]] });
  const { id: driveId } = await prisma.drive.findFirstOrThrow({ where: { jobId } });
  if (status !== "REQUESTED") await prisma.drive.update({ where: { id: driveId }, data: { status } }); // Phase 5's step
  return { jobId, driveId };
}

/** The application the apply flow (PR 4.2) will write: the row and its APPLIED event. */
async function apply(who: Who, driveId: string): Promise<string> {
  const studentId = actor[who].STUDENT.profileId;
  return prisma.$transaction(async (tx) => {
    const app = await tx.application.create({ data: { driveId, studentId }, select: { id: true } });
    await tx.applicationEvent.create({ data: { applicationId: app.id, toStatus: "APPLIED", actorId: studentId } });
    return app.id;
  });
}

const titles = async (who: Who, filters = {}) =>
  (await listStudentDrives(prisma, actor[who].STUDENT, filters)).eligible.map((d) => d.title).sort();

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  current.prisma = prisma;
  for (const who of Object.keys(ids) as Who[]) {
    await createOfficer(prisma, ids[who], { fullName: "Test Officer", collegeName: "Sunrise College", city: "Pune" });
    await createRecruiter(prisma, ids[who], { fullName: "Test Recruiter", companyName: "Example Labs" });
    const [college] = await listWorldColleges(prisma, ids[who]);
    collegeOf[who] = college!.id;
    await createStudent(prisma, ids[who], { fullName: "Test Student", collegeId: college!.id });
    actor[who] = {
      STUDENT: (await loadActor(prisma, ids[who], "STUDENT"))!,
      RECRUITER: (await loadActor(prisma, ids[who], "RECRUITER"))!,
      OFFICER: (await loadActor(prisma, ids[who], "OFFICER"))!,
    };
  }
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
    expect(await getStudentProfile(prisma, actor.asha.STUDENT)).toEqual({ detail: null, locked: false });
    const result = await saveStudentDetail(prisma, actor.asha.STUDENT, PROFILE);
    expect(result).toEqual({ status: "ok", message: "Profile saved." });
    expect(await getStudentProfile(prisma, actor.asha.STUDENT)).toEqual({ detail: PROFILE, locked: false });
    expect(await prisma.studentDetail.count({ where: { profileId: actor.bala.STUDENT.profileId } })).toBe(0);
  });

  it("audits which fields changed, never their values", async () => {
    await saveStudentDetail(prisma, actor.asha.STUDENT, { ...PROFILE, cgpa: 8.4, skills: ["Rust"] });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entity: "student_detail", entityId: actor.asha.STUDENT.profileId },
      orderBy: { at: "desc" },
    });
    expect(audit.details).toEqual({ fields: ["cgpa", "skills"] });
    expect(JSON.stringify(audit.details)).not.toMatch(/8\.4|Rust/);
    await saveStudentDetail(prisma, actor.asha.STUDENT, PROFILE);
  });

  it("locks branch and CGPA once the student has applied, but not the year or skills", async () => {
    await saveStudentDetail(prisma, actor.chitra.STUDENT, PROFILE);
    const { driveId } = await drive("chitra");
    await apply("chitra", driveId);
    expect((await getStudentProfile(prisma, actor.chitra.STUDENT)).locked).toBe(true);

    for (const change of [{ branch: "IT" }, { cgpa: 9.5 }]) {
      await expectDomainError(saveStudentDetail(prisma, actor.chitra.STUDENT, { ...PROFILE, ...change }), /locked/);
    }
    await saveStudentDetail(prisma, actor.chitra.STUDENT, { ...PROFILE, gradYear: 2028, skills: ["Go"] });
    expect((await getStudentProfile(prisma, actor.chitra.STUDENT)).detail).toEqual({
      ...PROFILE,
      gradYear: 2028,
      skills: ["Go"],
    });
  });
});

describe("the drives list", () => {
  it("asks for a complete profile first", async () => {
    await drive("bala");
    const list = await listStudentDrives(prisma, actor.bala.STUDENT, {});
    expect(list).toMatchObject({ profileComplete: false, placed: false, eligible: [] });
  });

  it("shows approved drives the student is eligible for, and counts the others with what they need", async () => {
    await saveStudentDetail(prisma, actor.bala.STUDENT, PROFILE);
    await drive("bala", { title: "Open To All", branches: [] });
    await drive("bala", { title: "High Bar", minCgpa: 9 });
    await drive("bala", { title: "Managers Only", branches: ["MBA"] });
    await drive("bala", { title: "Not Approved Yet" }, "REQUESTED");
    await drive("bala", { title: "Turned Down" }, "REJECTED");
    await drive("bala", { title: "Already Closed" }, "CLOSED");

    const list = await listStudentDrives(prisma, actor.bala.STUDENT, {});
    expect(list.eligible.map((d) => d.title).sort()).toEqual(["Graduate Engineer", "Open To All"]);
    expect(list.ineligible).toEqual({ count: 2, reasons: ["CGPA_TOO_LOW", "BRANCH_NOT_ALLOWED"] });
    expect(list.eligible.find((d) => d.title === "Open To All")).toMatchObject({
      companyName: "Example Labs",
      location: "Pune",
      minPackage: 600000,
      maxPackage: 900000,
      branches: [],
    });
  });

  it("never shows another visitor's drives", async () => {
    await drive("bala", { title: "Bala Only Role", branches: [] });
    expect(await titles("asha")).not.toContain("Bala Only Role");
    expect(await titles("bala")).toContain("Bala Only Role");
  });

  it("filters by title, location and minimum package", async () => {
    await saveStudentDetail(prisma, actor.asha.STUDENT, PROFILE);
    await drive("asha", {
      title: "Data Analyst",
      location: "Bengaluru (hybrid)",
      minPackage: 400000,
      maxPackage: 500000,
    });
    await drive("asha", { title: "Backend Engineer", location: "Pune", minPackage: 800000, maxPackage: 1200000 });
    expect(await titles("asha", { title: "engineer" })).toEqual(["Backend Engineer"]);
    expect(await titles("asha", { location: "bengaluru" })).toEqual(["Data Analyst"]);
    // A job qualifies when it can pay at least the amount: its maximum reaches it.
    expect(await titles("asha", { minPackage: 1000000 })).toEqual(["Backend Engineer"]);
    expect(await titles("asha", { title: "analyst", location: "pune" })).toEqual([]);
  });

  it("shows nothing to apply to once the student has accepted an offer", async () => {
    const { driveId } = await drive("chitra", { title: "Accepted Role" });
    await drive("chitra", { title: "Another Role" });
    const applicationId = await apply("chitra", driveId);
    // The accepted offer as PR 4.3 will write it (status, events and offer agree).
    await prisma.$transaction([
      prisma.application.update({ where: { id: applicationId }, data: { status: "ACCEPTED" } }),
      prisma.offer.create({
        data: { applicationId, package: 700000, joiningDate: new Date("2027-07-01"), status: "ACCEPTED" },
      }),
    ]);
    const list = await listStudentDrives(prisma, actor.chitra.STUDENT, {});
    expect(list.placed).toBe(true);
    expect(list.eligible).toEqual([]);
  });
});

describe("the real profile action", () => {
  const fields = { branch: "IT", gradYear: "2027", cgpa: "7.5", skills: "Java, Spring" };

  it.each(["RECRUITER", "OFFICER"] as const)("refuses a %s and writes nothing", async (role) => {
    current.actor = actor.bala[role];
    const before = await prisma.studentDetail.count();
    expect(await actions.saveStudentDetailAction(IDLE, form(fields))).toEqual(REFUSED);
    expect(await prisma.studentDetail.count()).toBe(before);
  });

  it("saves the student's profile, and explains bad input without writing", async () => {
    current.actor = actor.bala.STUDENT;
    expect(await actions.saveStudentDetailAction(IDLE, form(fields))).toEqual({
      status: "ok",
      message: "Profile saved.",
    });
    expect((await getStudentProfile(prisma, actor.bala.STUDENT)).detail).toEqual({
      branch: "IT",
      gradYear: 2027,
      cgpa: 7.5,
      skills: ["Java", "Spring"],
    });
    const bad = await actions.saveStudentDetailAction(IDLE, form({ ...fields, cgpa: "11", branch: "" }));
    expect(bad.status === "error" && Object.keys(bad.fieldErrors ?? {}).sort()).toEqual(["branch", "cgpa"]);
    expect((await getStudentProfile(prisma, actor.bala.STUDENT)).detail?.cgpa).toBe(7.5);
  });
});
