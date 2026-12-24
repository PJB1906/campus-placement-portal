// The officer's drive requests (PR 5.1, D17, D20) against a database built from the real migrations:
// approving, rejecting, closing and dating drives at the officer's own college. Drives start as the
// recruiter's real requests. The real exported actions are called as every role; only the request
// plumbing is replaced (getActor, getPrisma, refresh). Each test makes its own visitors. All data
// is synthetic.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import type { DriveStatus } from "@/generated/prisma/enums";
import { DomainError } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import { runReconciliation } from "../../scripts/lib/reconcile";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { drive as makeDrive, JOB, strayRequests, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";
import { holdOpen, outcome, untilWaitingOrDone } from "./helpers/locks";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const {
  approveDrive,
  closeDrive,
  countCollegeDrives,
  countDrivesWithoutApplicants,
  listCollegeDrives,
  rejectDrive,
  setDriveDate,
} = await import("@/lib/demo/officer-drives");
const { changeStage } = await import("@/lib/demo/applications");
const { requestDrives, updateJob } = await import("@/lib/demo/jobs");
const { listStudentDrives, saveStudentDetail } = await import("@/lib/demo/students");
const { applyToDrive } = await import("@/lib/demo/student-applications");
const actions = await import("@/app/actions/officer");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const PROFILE = { branch: "CSE", gradYear: gradYearRange().from + 1, cgpa: 8, skills: ["Python"] };
const IDLE = { status: "idle" } as const;
const REFUSED = { status: "error", message: "Your current role can't do that." };
const NOT_HERE = /^That drive is not at your college\.$/;
/** Thirty days from today in India: inside the 12-month window. */
const SOON = new Date(Date.parse(todayInIndia()) + 30 * 86_400_000).toISOString().slice(0, 10);

const visitor = () => makeVisitor(prisma);
const drive = (v: Visitor, status: DriveStatus = "REQUESTED", job: Partial<typeof JOB> = {}) =>
  makeDrive(prisma, v, job, status);

/** A visitor whose student has completed their profile. */
async function withStudent(profile: Partial<typeof PROFILE> = {}): Promise<Visitor> {
  const v = await visitor();
  await saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, ...profile });
  return v;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, val] of Object.entries(fields)) data.append(k, val);
  return data;
}

async function expectDomainError(promise: Promise<unknown>, message: RegExp) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toThrow(message);
}

const driveRow = (id: string) =>
  prisma.drive.findUniqueOrThrow({ where: { id }, select: { status: true, approvedBy: true, driveDate: true } });
const statusOf = async (id: string) => (await driveRow(id)).status;
const jobOf = async (driveId: string) => (await prisma.drive.findUniqueOrThrow({ where: { id: driveId } })).jobId;

/** Holds the job's row lock, as any writer of the job's drives would (D17). */
const holdJob = (jobId: string) =>
  holdOpen(prisma, async (tx) => {
    await tx.$queryRaw`select id from job where id = ${jobId}::uuid for update`;
  });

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

describe("approving", () => {
  it("approves a requested drive, records who approved it, and audits it", async () => {
    const v = await visitor();
    const id = await drive(v);
    expect(await approveDrive(prisma, v.OFFICER, { driveId: id })).toEqual({
      status: "ok",
      message: "Drive approved.",
    });
    expect(await driveRow(id)).toMatchObject({ status: "APPROVED", approvedBy: v.OFFICER.profileId });
    const audits = await prisma.auditLog.findMany({ where: { action: "drive.approve", entityId: id } });
    expect(audits.map((a) => [a.actorId, a.details])).toEqual([[v.OFFICER.profileId, { jobId: await jobOf(id) }]]);
  });

  it("makes the drive visible to eligible students only (Phase 5's done when)", async () => {
    const v = await withStudent({ cgpa: 8 });
    const id = await drive(v, "REQUESTED", { title: "Approved Role", minCgpa: 7 });
    expect((await listStudentDrives(prisma, v.STUDENT, {})).eligible).toEqual([]);
    await approveDrive(prisma, v.OFFICER, { driveId: id });
    expect((await listStudentDrives(prisma, v.STUDENT, {})).eligible.map((d) => d.title)).toEqual(["Approved Role"]);

    const low = await withStudent({ cgpa: 6 });
    const theirs = await drive(low, "REQUESTED", { minCgpa: 7 });
    await approveDrive(prisma, low.OFFICER, { driveId: theirs });
    const list = await listStudentDrives(prisma, low.STUDENT, {});
    expect(list.eligible).toEqual([]);
    expect(list.ineligible).toEqual({ count: 1, reasons: ["CGPA_TOO_LOW"] });
  });

  it("locks the job's package, CGPA and branches (D17)", async () => {
    const v = await visitor();
    const id = await drive(v);
    await approveDrive(prisma, v.OFFICER, { driveId: id });
    await expectDomainError(
      updateJob(prisma, v.RECRUITER, { ...JOB, jobId: await jobOf(id), minCgpa: 8 }),
      /^Package, CGPA and branches are locked because a drive for this job is approved\.$/,
    );
  });

  it.each([
    ["APPROVED", "approved"],
    ["REJECTED", "rejected"],
    ["CLOSED", "closed"],
  ] as const)("refuses a drive that is %s", async (status, label) => {
    const v = await visitor();
    const id = await drive(v, status);
    await expectDomainError(
      approveDrive(prisma, v.OFFICER, { driveId: id }),
      new RegExp(`^Only a requested drive can be approved\\. This one is ${label}\\.$`),
    );
    expect(await statusOf(id)).toBe(status);
  });
});

describe("rejecting", () => {
  it("rejects a requested drive and audits it; the recruiter may then request again", async () => {
    const v = await visitor();
    const id = await drive(v);
    expect(await rejectDrive(prisma, v.OFFICER, { driveId: id })).toEqual({
      status: "ok",
      message: "Drive request rejected.",
    });
    expect(await driveRow(id)).toMatchObject({ status: "REJECTED", approvedBy: null });
    const audits = await prisma.auditLog.findMany({ where: { action: "drive.reject", entityId: id } });
    expect(audits).toHaveLength(1);
    await requestDrives(prisma, v.RECRUITER, { jobId: await jobOf(id), collegeIds: [v.collegeId] });
    expect(await prisma.drive.count({ where: { jobId: await jobOf(id) } })).toBe(2);
  });

  it.each([
    ["APPROVED", "approved"],
    ["REJECTED", "rejected"],
    ["CLOSED", "closed"],
  ] as const)("refuses a drive that is %s (an approved one may have applicants)", async (status, label) => {
    const v = await visitor();
    const id = await drive(v, status);
    await expectDomainError(
      rejectDrive(prisma, v.OFFICER, { driveId: id }),
      new RegExp(`^Only a requested drive can be rejected\\. This one is ${label}\\.$`),
    );
    expect(await statusOf(id)).toBe(status);
  });
});

describe("closing", () => {
  it("closes an approved drive: no new applications, but its applicants carry on", async () => {
    const v = await withStudent();
    const id = await drive(v, "APPROVED");
    await applyToDrive(prisma, v.STUDENT, { driveId: id });
    expect(await closeDrive(prisma, v.OFFICER, { driveId: id })).toEqual({ status: "ok", message: "Drive closed." });
    expect(await statusOf(id)).toBe("CLOSED");
    expect(await prisma.auditLog.count({ where: { action: "drive.close", entityId: id } })).toBe(1);

    // The recruiter can still move the applicant on (D17).
    const app = await prisma.application.findFirstOrThrow({ where: { driveId: id } });
    expect(await changeStage(prisma, v.RECRUITER, { applicationId: app.id, to: "SHORTLISTED" })).toMatchObject({
      status: "ok",
    });
    // Another student can't apply any more.
    const other = await withStudent();
    const open = await drive(other, "APPROVED");
    await closeDrive(prisma, other.OFFICER, { driveId: open });
    expect((await listStudentDrives(prisma, other.STUDENT, {})).eligible).toEqual([]);
    await expectDomainError(
      applyToDrive(prisma, other.STUDENT, { driveId: open }),
      /^This drive is not open for applications\.$/,
    );
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it.each([
    ["REQUESTED", "requested"],
    ["REJECTED", "rejected"],
    ["CLOSED", "closed"],
  ] as const)("refuses a drive that is %s", async (status, label) => {
    const v = await visitor();
    const id = await drive(v, status);
    await expectDomainError(
      closeDrive(prisma, v.OFFICER, { driveId: id }),
      new RegExp(`^Only an approved drive can be closed\\. This one is ${label}\\.$`),
    );
    expect(await statusOf(id)).toBe(status);
  });
});

describe("the drive date", () => {
  it.each(["REQUESTED", "APPROVED"] as const)("sets and clears the date of a %s drive", async (status) => {
    const v = await visitor();
    const id = await drive(v, status);
    expect(await setDriveDate(prisma, v.OFFICER, { driveId: id, driveDate: SOON })).toEqual({
      status: "ok",
      message: "Drive date saved.",
    });
    expect((await driveRow(id)).driveDate?.toISOString().slice(0, 10)).toBe(SOON);
    expect(await setDriveDate(prisma, v.OFFICER, { driveId: id, driveDate: null })).toEqual({
      status: "ok",
      message: "Drive date cleared.",
    });
    expect((await driveRow(id)).driveDate).toBeNull();
    expect(await prisma.auditLog.count({ where: { action: "drive.setDate", entityId: id } })).toBe(2);
  });

  it("shows the date to students", async () => {
    const v = await withStudent();
    const id = await drive(v, "APPROVED");
    await setDriveDate(prisma, v.OFFICER, { driveId: id, driveDate: SOON });
    expect((await listStudentDrives(prisma, v.STUDENT, {})).eligible[0]?.driveDate).toBe(SOON);
  });

  it.each([
    ["REJECTED", "rejected"],
    ["CLOSED", "closed"],
  ] as const)("refuses a drive that is %s", async (status, label) => {
    const v = await visitor();
    const id = await drive(v, status);
    await expectDomainError(
      setDriveDate(prisma, v.OFFICER, { driveId: id, driveDate: SOON }),
      new RegExp(`^Only a requested or approved drive can have a date\\. This one is ${label}\\.$`),
    );
  });
});

describe("the officer's own college only", () => {
  const moves = [
    ["approve", (v: Visitor, driveId: string) => approveDrive(prisma, v.OFFICER, { driveId })],
    ["reject", (v: Visitor, driveId: string) => rejectDrive(prisma, v.OFFICER, { driveId })],
    ["close", (v: Visitor, driveId: string) => closeDrive(prisma, v.OFFICER, { driveId })],
    ["date", (v: Visitor, driveId: string) => setDriveDate(prisma, v.OFFICER, { driveId, driveDate: SOON })],
  ] as const;

  it.each(moves)("refuses to %s another visitor's drive, as if it didn't exist", async (_name, move) => {
    const [one, two] = [await visitor(), await visitor()];
    const theirs = await drive(two, "APPROVED");
    await expectDomainError(move(one, theirs), NOT_HERE);
    expect(await driveRow(theirs)).toMatchObject({ status: "APPROVED", driveDate: null });
  });

  it.each(["STUDENT", "RECRUITER"] as const)("refuses the same visitor's %s profile", async (role) => {
    const v = await visitor();
    const id = await drive(v);
    await expectDomainError(approveDrive(prisma, v[role], { driveId: id }), NOT_HERE);
    await expectDomainError(rejectDrive(prisma, v[role], { driveId: id }), NOT_HERE);
    expect(await statusOf(id)).toBe("REQUESTED");
  });

  it("lists only the drives at the officer's college, newest first, with applicant counts", async () => {
    const v = await withStudent();
    const first = await drive(v, "APPROVED", { title: "First Role", location: "Chennai" });
    await applyToDrive(prisma, v.STUDENT, { driveId: first });
    await drive(v, "REQUESTED", { title: "Second Role", minCgpa: 7.5, branches: ["CSE", "IT"] });
    const other = await visitor();
    await drive(other, "REQUESTED", { title: "Someone Else's Role" });

    const list = await listCollegeDrives(prisma, v.OFFICER);
    expect(list.map((d) => [d.title, d.status, d.applicants])).toEqual([
      ["Second Role", "REQUESTED", 0],
      ["First Role", "APPROVED", 1],
    ]);
    expect(list[0]).toMatchObject({
      companyName: "Example Labs",
      description: JOB.description,
      location: "Pune",
      minPackage: 600000,
      maxPackage: 900000,
      minCgpa: 7.5,
      branches: ["CSE", "IT"],
      driveDate: null,
      requestedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
  });

  it("counts the drives at the officer's college in each status, and none for another role", async () => {
    const none = { REQUESTED: 0, APPROVED: 0, REJECTED: 0, CLOSED: 0 };
    const v = await visitor();
    await strayRequests(prisma, v);
    expect(await countCollegeDrives(prisma, v.OFFICER)).toEqual(none);
    const id = await drive(v);
    await drive(v);
    for (const status of ["APPROVED", "REJECTED", "CLOSED"] as const) await drive(v, status);
    expect(await countCollegeDrives(prisma, v.OFFICER)).toEqual({ REQUESTED: 2, APPROVED: 1, REJECTED: 1, CLOSED: 1 });
    await approveDrive(prisma, v.OFFICER, { driveId: id });
    expect(await countCollegeDrives(prisma, v.OFFICER)).toEqual({ REQUESTED: 1, APPROVED: 2, REJECTED: 1, CLOSED: 1 });
    for (const role of ["STUDENT", "RECRUITER"] as const) {
      expect(await countCollegeDrives(prisma, v[role]), role).toEqual(none);
    }
  });

  it("counts the approved drives nobody has applied to, at the officer's college only", async () => {
    await drive(await visitor(), "APPROVED");
    const v = await withStudent();
    expect(await countDrivesWithoutApplicants(prisma, v.OFFICER)).toBe(0);
    const applied = await drive(v, "APPROVED");
    for (const status of ["APPROVED", "REQUESTED", "REJECTED", "CLOSED"] as const) await drive(v, status);
    expect(await countDrivesWithoutApplicants(prisma, v.OFFICER)).toBe(2);
    await applyToDrive(prisma, v.STUDENT, { driveId: applied });
    expect(await countDrivesWithoutApplicants(prisma, v.OFFICER)).toBe(1);
    for (const role of ["STUDENT", "RECRUITER"] as const) {
      expect(await countDrivesWithoutApplicants(prisma, v[role]), role).toBe(0);
    }
  });

  it("is empty for another role's view of the same world, even the student at that college", async () => {
    const v = await visitor();
    await drive(v);
    expect(await listCollegeDrives(prisma, v.STUDENT)).toEqual([]);
    expect(await listCollegeDrives(prisma, v.RECRUITER)).toEqual([]);
  });
});

describe("the job lock (D17)", () => {
  const moves = [
    ["approve", "REQUESTED", (v: Visitor, driveId: string) => approveDrive(prisma, v.OFFICER, { driveId })],
    ["reject", "REQUESTED", (v: Visitor, driveId: string) => rejectDrive(prisma, v.OFFICER, { driveId })],
    ["close", "APPROVED", (v: Visitor, driveId: string) => closeDrive(prisma, v.OFFICER, { driveId })],
    [
      "date",
      "APPROVED",
      (v: Visitor, driveId: string) => setDriveDate(prisma, v.OFFICER, { driveId, driveDate: SOON }),
    ],
  ] as const;

  it.each(moves)("%s waits for another writer of the job's drives", async (_name, status, move) => {
    const v = await visitor();
    const id = await drive(v, status);
    const writer = holdJob(await jobOf(id));
    await writer.isHeld;
    const result = outcome(move(v, id));
    await untilWaitingOrDone(db.client, result);
    expect(await driveRow(id)).toMatchObject({ status, driveDate: null });
    writer.release();
    await writer.done;
    expect(await result).toBe("done");
  });

  it("refuses a recruiter's rule change queued behind an approval", async () => {
    const v = await visitor();
    const id = await drive(v);
    const jobId = await jobOf(id);
    const writer = holdJob(jobId);
    await writer.isHeld;
    const approving = outcome(approveDrive(prisma, v.OFFICER, { driveId: id }));
    await untilWaitingOrDone(db.client, approving);
    const editing = outcome(updateJob(prisma, v.RECRUITER, { ...JOB, jobId, minCgpa: 8 }));
    await untilWaitingOrDone(db.client, editing, 2);
    writer.release();
    await writer.done;
    expect(await approving).toBe("done");
    const err = await editing;
    expect(err).toBeInstanceOf(DomainError);
    expect((err as Error).message).toMatch(/^Package, CGPA and branches are locked/);
    expect((await prisma.job.findUniqueOrThrow({ where: { id: jobId } })).minCgpa.toNumber()).toBe(JOB.minCgpa);
  });

  it("ends an approval and a rejection queued together in exactly one", async () => {
    const v = await visitor();
    const id = await drive(v);
    // Both are made to overlap: they queue behind a held job lock, then run once it is released.
    const writer = holdJob(await jobOf(id));
    await writer.isHeld;
    const approving = approveDrive(prisma, v.OFFICER, { driveId: id });
    const rejecting = rejectDrive(prisma, v.OFFICER, { driveId: id });
    const both = Promise.allSettled([approving, rejecting]);
    await untilWaitingOrDone(db.client, both, 2);
    expect(await statusOf(id)).toBe("REQUESTED");
    writer.release();
    await writer.done;
    const results = await both;
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const loser = results.find((r) => r.status === "rejected");
    expect(loser?.reason).toBeInstanceOf(DomainError);
    expect((loser?.reason as Error).message).toMatch(/^Only a requested drive can be (approved|rejected)\./);
  });

  it("doesn't deadlock with an apply, which holds the profile and then the job in share mode", async () => {
    const v = await withStudent();
    const id = await drive(v, "APPROVED");
    const writer = holdJob(await jobOf(id));
    await writer.isHeld;
    const applying = outcome(applyToDrive(prisma, v.STUDENT, { driveId: id }));
    await untilWaitingOrDone(db.client, applying);
    const closing = outcome(closeDrive(prisma, v.OFFICER, { driveId: id }));
    await untilWaitingOrDone(db.client, closing, 2);
    writer.release();
    await writer.done;
    // The apply was first in the queue for the job, so it applies before the drive closes.
    expect([await applying, await closing]).toEqual(["done", "done"]);
    expect(await statusOf(id)).toBe("CLOSED");
    expect(await prisma.application.count({ where: { driveId: id } })).toBe(1);
  });
});

describe("the real actions", () => {
  it.each(["STUDENT", "RECRUITER"] as const)("refuse a %s and write nothing", async (role) => {
    const v = await visitor();
    const requested = await drive(v);
    const approved = await drive(v, "APPROVED");
    current.actor = v[role];
    expect(await actions.approveDriveAction(IDLE, form({ driveId: requested }))).toEqual(REFUSED);
    expect(await actions.rejectDriveAction(IDLE, form({ driveId: requested, confirm: "on" }))).toEqual(REFUSED);
    expect(await actions.closeDriveAction(IDLE, form({ driveId: approved, confirm: "on" }))).toEqual(REFUSED);
    expect(await actions.setDriveDateAction(IDLE, form({ driveId: approved, driveDate: SOON }))).toEqual(REFUSED);
    expect([await statusOf(requested), await driveRow(approved)]).toEqual([
      "REQUESTED",
      expect.objectContaining({ status: "APPROVED", driveDate: null }),
    ]);
  });

  it("approve, and refusals come back as messages on the form", async () => {
    const v = await visitor();
    const id = await drive(v);
    current.actor = v.OFFICER;
    expect(await actions.approveDriveAction(IDLE, form({ driveId: id }))).toEqual({
      status: "ok",
      message: "Drive approved.",
    });
    expect(await actions.approveDriveAction(IDLE, form({ driveId: id }))).toEqual({
      status: "error",
      message: "Only a requested drive can be approved. This one is approved.",
    });
  });

  it("reject and close only with the confirmation ticked", async () => {
    const v = await visitor();
    const requested = await drive(v);
    const approved = await drive(v, "APPROVED");
    current.actor = v.OFFICER;
    const unticked = [
      await actions.rejectDriveAction(IDLE, form({ driveId: requested })),
      await actions.closeDriveAction(IDLE, form({ driveId: approved })),
    ];
    expect(unticked.map((s) => s.status === "error" && Object.keys(s.fieldErrors ?? {}))).toEqual([
      ["confirm"],
      ["confirm"],
    ]);
    expect([await statusOf(requested), await statusOf(approved)]).toEqual(["REQUESTED", "APPROVED"]);
    expect(await actions.rejectDriveAction(IDLE, form({ driveId: requested, confirm: "on" }))).toMatchObject({
      status: "ok",
    });
    expect(await actions.closeDriveAction(IDLE, form({ driveId: approved, confirm: "on" }))).toMatchObject({
      status: "ok",
    });
    expect([await statusOf(requested), await statusOf(approved)]).toEqual(["REJECTED", "CLOSED"]);
  });

  it("set a date, with a bad one refused on its field", async () => {
    const v = await visitor();
    const id = await drive(v, "APPROVED");
    current.actor = v.OFFICER;
    const bad = await actions.setDriveDateAction(IDLE, form({ driveId: id, driveDate: "2020-01-01" }));
    expect(bad.status === "error" && Object.keys(bad.fieldErrors ?? {})).toEqual(["driveDate"]);
    expect(await actions.setDriveDateAction(IDLE, form({ driveId: id, driveDate: SOON }))).toEqual({
      status: "ok",
      message: "Drive date saved.",
    });
  });
});
