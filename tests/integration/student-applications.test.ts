// Applying, withdrawing and the student's applications (PR 4.2, D18) against a database built from
// the real migrations. Drive approval is the officer's step (Phase 5), so drives are approved by a
// direct update. The real exported actions are called as every role; only the request plumbing is
// replaced (getActor, getPrisma, refresh). Each test makes its own visitors. All data is synthetic.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { DriveStatus } from "@/generated/prisma/enums";
import { DomainError } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import { runReconciliation } from "../../scripts/lib/reconcile";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { drive as makeDrive, JOB, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { changeStage, createApplication, makeOffer, transitionApplication } = await import("@/lib/demo/applications");
const { getStudentProfile, listStudentDrives, lockOwnStudent, saveStudentDetail } = await import("@/lib/demo/students");
const { applyToDrive, listStudentApplications, withdrawApplication } = await import("@/lib/demo/student-applications");
const actions = await import("@/app/actions/students");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const PROFILE = { branch: "CSE", gradYear: gradYearRange().from + 1, cgpa: 8, skills: ["Python"] };
/** Sixty days from today in India: always inside the offer's 12-month window. */
const JOINING = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);
const IDLE = { status: "idle" } as const;
const REFUSED = { status: "error", message: "Your current role can't do that." };
const APPLIED = { status: "ok", message: "Applied." };

const visitor = () => makeVisitor(prisma);
const drive = (v: Visitor, job: Partial<typeof JOB> = {}, status?: Parameters<typeof makeDrive>[3]) =>
  makeDrive(prisma, v, job, status);

/** A visitor whose student has completed their profile. */
async function student(profile: Partial<typeof PROFILE> = {}): Promise<Visitor> {
  const v = await visitor();
  await saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, ...profile });
  return v;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.append(k, v);
  return data;
}

async function expectDomainError(promise: Promise<unknown>, message: RegExp) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toThrow(message);
}

const applicationsOf = (v: Visitor) =>
  prisma.application.findMany({ where: { studentId: v.STUDENT.profileId }, orderBy: { appliedAt: "asc" } });

async function eventsOf(applicationId: string) {
  const events = await prisma.applicationEvent.findMany({ where: { applicationId }, orderBy: { seq: "asc" } });
  return events.map((e) => [e.fromStatus, e.toStatus, e.actorId]);
}

/** Applies through the domain code and returns the new application's id. */
async function applied(v: Visitor, driveId: string): Promise<string> {
  await applyToDrive(prisma, v.STUDENT, { driveId });
  const app = await prisma.application.findUniqueOrThrow({
    where: { driveId_studentId: { driveId, studentId: v.STUDENT.profileId } },
  });
  return app.id;
}

/**
 * Runs `work` in a transaction and keeps it open, holding its locks, until `release()`. Stands in
 * for another request that is midway through its own change.
 */
function holdOpen(work: (tx: Prisma.TransactionClient) => Promise<void>) {
  let release!: () => void;
  let held!: () => void;
  const isHeld = new Promise<void>((resolve) => (held = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  const done = prisma.$transaction(
    async (tx) => {
      await work(tx);
      held();
      await released;
    },
    { timeout: 20_000 },
  );
  return { isHeld, release, done };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Settles to the error, or to "done", so a pending promise can't become an unhandled rejection. */
const outcome = (promise: Promise<unknown>) =>
  promise.then(
    () => "done",
    (err: unknown) => err,
  );

/**
 * Waits until `settles` has settled or a session of this test database is waiting for a lock, so a
 * lock test doesn't rely on timing: it releases the held lock only once the apply is either stuck
 * behind it or already done (which, on correct code, the test then catches).
 */
async function untilWaitingOrDone(settles: Promise<unknown>): Promise<void> {
  let done = false;
  void settles.then(() => (done = true));
  for (let i = 0; i < 500 && !done; i++) {
    const { rows } = await db.client.query<{ n: number }>(
      `select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if (rows[0]!.n > 0) return;
    await pause(20);
  }
  if (!done) throw new Error("the apply neither finished nor waited for a lock within 10 seconds");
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

describe("applying", () => {
  it("creates the application with its APPLIED event, and audits it without personal data", async () => {
    const v = await student();
    const driveId = await drive(v);
    expect(await applyToDrive(prisma, v.STUDENT, { driveId })).toEqual(APPLIED);

    const [app] = await applicationsOf(v);
    expect(app).toMatchObject({ driveId, status: "APPLIED" });
    expect(await eventsOf(app!.id)).toEqual([[null, "APPLIED", v.STUDENT.profileId]]);
    const audits = await prisma.auditLog.findMany({ where: { entity: "application", entityId: app!.id } });
    expect(audits.map((a) => [a.action, a.actorId, a.details])).toEqual([
      ["application.apply", v.STUDENT.profileId, { driveId }],
    ]);
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  const refusals: [string, { profile: boolean }, Partial<typeof JOB>, DriveStatus, RegExp][] = [
    ["the student has no profile yet", { profile: false }, {}, "APPROVED", /^Complete your profile before applying\.$/],
    [
      "the CGPA is below the minimum",
      { profile: true },
      { minCgpa: 8.01 },
      "APPROVED",
      /^Your CGPA is below this job's minimum\.$/,
    ],
    [
      "the branch isn't allowed",
      { profile: true },
      { branches: ["MBA"] },
      "APPROVED",
      /^This job is not open to your branch\.$/,
    ],
    ["the drive is only requested", { profile: true }, {}, "REQUESTED", /^This drive is not open for applications\.$/],
    ["the drive was turned down", { profile: true }, {}, "REJECTED", /^This drive is not open for applications\.$/],
    ["the drive is closed", { profile: true }, {}, "CLOSED", /^This drive is not open for applications\.$/],
  ];
  it.each(refusals)("refuses when %s, and writes nothing", async (_label, { profile }, job, status, message) => {
    const v = profile ? await student() : await visitor();
    const driveId = await drive(v, job, status);
    await expectDomainError(applyToDrive(prisma, v.STUDENT, { driveId }), message);
    expect(await applicationsOf(v)).toEqual([]);
  });

  it("accepts a CGPA exactly at the minimum", async () => {
    const v = await student({ cgpa: 7.5 });
    expect(await applyToDrive(prisma, v.STUDENT, { driveId: await drive(v, { minCgpa: 7.5 }) })).toEqual(APPLIED);
  });

  it("refuses a student who has accepted an offer", async () => {
    const v = await student();
    const first = await applied(v, await drive(v, { title: "Accepted Role" }));
    await changeStage(prisma, v.RECRUITER, { applicationId: first, to: "SHORTLISTED" });
    await changeStage(prisma, v.RECRUITER, { applicationId: first, to: "INTERVIEWED" });
    await makeOffer(prisma, v.RECRUITER, { applicationId: first, offerPackage: 700000, joiningDate: JOINING });
    // Accepting, as PR 4.3 will: the move through the state machine and the offer, together.
    await prisma.$transaction(async (tx) => {
      const move = { applicationId: first, from: "OFFERED", to: "ACCEPTED", role: "STUDENT" } as const;
      await transitionApplication(tx, { ...move, actorId: v.STUDENT.profileId });
      await tx.offer.update({ where: { applicationId: first }, data: { status: "ACCEPTED" } });
    });
    await expectDomainError(
      applyToDrive(prisma, v.STUDENT, { driveId: await drive(v, { title: "Another Role" }) }),
      /^You have accepted an offer, so you can't apply to more drives\.$/,
    );
    expect(await applicationsOf(v)).toHaveLength(1);
  });

  it("refuses another visitor's drive as if it didn't exist", async () => {
    const [one, two] = [await student(), await student()];
    const theirs = await drive(two);
    await expectDomainError(
      applyToDrive(prisma, one.STUDENT, { driveId: theirs }),
      /^That drive is not in your demo\.$/,
    );
    expect(await applicationsOf(one)).toEqual([]);
  });

  it("refuses a second application to the same drive, and one after withdrawing", async () => {
    const v = await student();
    const driveId = await drive(v);
    const id = await applied(v, driveId);
    await expectDomainError(applyToDrive(prisma, v.STUDENT, { driveId }), /^You have already applied to this drive\.$/);
    await withdrawApplication(prisma, v.STUDENT, { applicationId: id });
    await expectDomainError(
      applyToDrive(prisma, v.STUDENT, { driveId }),
      /^You withdrew from this drive, so you can't apply to it again\.$/,
    );
    expect(await applicationsOf(v)).toHaveLength(1);
  });

  it("turns a duplicate that gets past the checks into the plain message (the unique key)", async () => {
    const v = await student();
    const driveId = await drive(v);
    await applied(v, driveId);
    const studentId = v.STUDENT.profileId;
    // Straight to the shared create function, skipping applyToDrive's lock and duplicate check.
    await expectDomainError(
      prisma.$transaction((tx) => createApplication(tx, { driveId, studentId })),
      /^You have already applied to this drive\.$/,
    );
  });

  it("ends two applications at once to the same drive in exactly one", async () => {
    const v = await student();
    const driveId = await drive(v);
    const results = await Promise.allSettled([0, 1, 2].map(() => applyToDrive(prisma, v.STUDENT, { driveId })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    // The losers get the plain explanation, not a database error: the profile lock queues them.
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect(r.reason).toBeInstanceOf(DomainError);
      expect((r.reason as Error).message).toBe("You have already applied to this drive.");
    }
    const [app] = await applicationsOf(v);
    expect(await eventsOf(app!.id)).toHaveLength(1);
  });

  it("waits for a profile change in progress, then judges the student by the changed CGPA", async () => {
    const v = await student({ cgpa: 8 });
    const driveId = await drive(v, { minCgpa: 7 });
    // Another request is saving a lower CGPA under the profile lock, as saveStudentDetail does.
    const save = holdOpen(async (tx) => {
      await lockOwnStudent(tx, v.STUDENT);
      await tx.studentDetail.update({ where: { profileId: v.STUDENT.profileId }, data: { cgpa: 6 } });
    });
    await save.isHeld;
    const result = outcome(applyToDrive(prisma, v.STUDENT, { driveId }));
    await untilWaitingOrDone(result);
    save.release();
    await save.done;
    const err = await result;
    expect(err).toBeInstanceOf(DomainError);
    expect((err as Error).message).toBe("Your CGPA is below this job's minimum.");
    expect(await applicationsOf(v)).toEqual([]);
  });

  it("waits for a drive change in progress (the job lock, D17), then refuses a drive closed meanwhile", async () => {
    const v = await student();
    const driveId = await drive(v);
    const { jobId } = await prisma.drive.findUniqueOrThrow({ where: { id: driveId } });
    // The officer closing the drive under the job lock, as every writer of a job's drives must (D17).
    const close = holdOpen(async (tx) => {
      await tx.$queryRaw`select id from job where id = ${jobId}::uuid for update`;
      await tx.drive.update({ where: { id: driveId }, data: { status: "CLOSED" } });
    });
    await close.isHeld;
    const result = outcome(applyToDrive(prisma, v.STUDENT, { driveId }));
    await untilWaitingOrDone(result);
    close.release();
    await close.done;
    const err = await result;
    expect(err).toBeInstanceOf(DomainError);
    expect((err as Error).message).toBe("This drive is not open for applications.");
    expect(await applicationsOf(v)).toEqual([]);
  });

  it("takes the profile lock before the job lock (the one order, so locks can't deadlock)", async () => {
    const v = await student();
    const driveId = await drive(v);
    const { jobId } = await prisma.drive.findUniqueOrThrow({ where: { id: driveId } });
    const writer = holdOpen(async (tx) => {
      await tx.$queryRaw`select id from job where id = ${jobId}::uuid for update`;
    });
    await writer.isHeld;
    const result = outcome(applyToDrive(prisma, v.STUDENT, { driveId }));
    await untilWaitingOrDone(result);
    // While the apply waits for the job, it already holds the student's profile.
    const profile = db.client.query(`select id from profile where id = $1 for update nowait`, [v.STUDENT.profileId]);
    await expect(profile).rejects.toMatchObject({ code: "55P03" }); // lock_not_available
    writer.release();
    await writer.done;
    expect(await result).toBe("done");
  });

  it("lets other students apply to the same job at the same time", async () => {
    const v = await student();
    const driveId = await drive(v);
    const { jobId } = await prisma.drive.findUniqueOrThrow({ where: { id: driveId } });
    // A student's apply holds the job lock in share mode only, so it doesn't block another apply.
    const other = holdOpen(async (tx) => {
      await tx.$queryRaw`select id from job where id = ${jobId}::uuid for share`;
    });
    await other.isHeld;
    const applying = outcome(applyToDrive(prisma, v.STUDENT, { driveId }));
    const first = await Promise.race([applying, pause(5_000).then(() => "still waiting")]);
    other.release();
    await other.done;
    await applying; // settles either way before the test ends
    expect(first).toBe("done");
  });
});

describe("withdrawing", () => {
  it.each(["APPLIED", "SHORTLISTED", "INTERVIEWED"] as const)(
    "withdraws from %s, writing the event and an audit row",
    async (stage) => {
      const v = await student();
      const id = await applied(v, await drive(v));
      if (stage !== "APPLIED") await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "SHORTLISTED" });
      if (stage === "INTERVIEWED") await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "INTERVIEWED" });

      expect(await withdrawApplication(prisma, v.STUDENT, { applicationId: id })).toEqual({
        status: "ok",
        message: "Application withdrawn.",
      });
      const events = await eventsOf(id);
      expect(events.at(-1)).toEqual([stage, "WITHDRAWN", v.STUDENT.profileId]);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "application.withdraw", entityId: id } });
      expect(audit.details).toEqual({ from: stage });
      expect(await runReconciliation(db.client)).toEqual([]);
    },
  );

  it("refuses once there is an offer or a final decision", async () => {
    const v = await student();
    const offered = await applied(v, await drive(v, { title: "Offered Role" }));
    await changeStage(prisma, v.RECRUITER, { applicationId: offered, to: "SHORTLISTED" });
    await changeStage(prisma, v.RECRUITER, { applicationId: offered, to: "INTERVIEWED" });
    await makeOffer(prisma, v.RECRUITER, { applicationId: offered, offerPackage: 700000, joiningDate: JOINING });
    const rejected = await applied(v, await drive(v, { title: "Rejected Role" }));
    await changeStage(prisma, v.RECRUITER, { applicationId: rejected, to: "REJECTED" });
    const withdrawn = await applied(v, await drive(v, { title: "Withdrawn Role" }));
    await withdrawApplication(prisma, v.STUDENT, { applicationId: withdrawn });

    for (const [id, message] of [
      [offered, "You can't withdraw once you have an offer."],
      [rejected, "You can't withdraw: the recruiter has rejected this application."],
      [withdrawn, "You have already withdrawn this application."],
    ] as const) {
      const attempt = withdrawApplication(prisma, v.STUDENT, { applicationId: id });
      await expect(attempt).rejects.toBeInstanceOf(DomainError);
      await expect(attempt).rejects.toThrow(message);
    }
    expect((await prisma.application.findUniqueOrThrow({ where: { id: offered } })).status).toBe("OFFERED");
  });

  it("keeps branch and CGPA locked: recruiters have seen them", async () => {
    const v = await student();
    const id = await applied(v, await drive(v));
    await withdrawApplication(prisma, v.STUDENT, { applicationId: id });
    expect((await getStudentProfile(prisma, v.STUDENT)).locked).toBe(true);
    await expectDomainError(saveStudentDetail(prisma, v.STUDENT, { ...PROFILE, cgpa: 9 }), /locked/);
  });

  it("refuses another visitor's application, and another role's view of the same world", async () => {
    const [one, two] = [await student(), await student()];
    const theirs = await applied(two, await drive(two));
    await expectDomainError(
      withdrawApplication(prisma, one.STUDENT, { applicationId: theirs }),
      /^That application is not in your demo\.$/,
    );
    // The same visitor's recruiter profile is not the student who applied.
    await expectDomainError(
      withdrawApplication(prisma, two.RECRUITER, { applicationId: theirs }),
      /^That application is not in your demo\.$/,
    );
    expect((await prisma.application.findUniqueOrThrow({ where: { id: theirs } })).status).toBe("APPLIED");
  });
});

describe("the student's applications", () => {
  it("lists the student's own applications, newest first, with their history and any offer", async () => {
    const started = todayInIndia();
    const v = await student();
    const first = await applied(v, await drive(v, { title: "First Role", location: "Chennai" }));
    await changeStage(prisma, v.RECRUITER, { applicationId: first, to: "SHORTLISTED" });
    await changeStage(prisma, v.RECRUITER, { applicationId: first, to: "INTERVIEWED" });
    await makeOffer(prisma, v.RECRUITER, { applicationId: first, offerPackage: 750000, joiningDate: JOINING });
    const second = await applied(v, await drive(v, { title: "Second Role" }));
    const other = await student();
    await applied(other, await drive(other, { title: "Someone Else's Role" }));

    const list = await listStudentApplications(prisma, v.STUDENT);
    // The day in India: the day the test started, or the next one if it ran across midnight.
    const today = expect.toBeOneOf([started, todayInIndia()]);
    expect(list.map((a) => a.title)).toEqual(["Second Role", "First Role"]);
    expect(list[0]).toEqual({
      id: second,
      title: "Second Role",
      companyName: "Example Labs",
      location: "Pune",
      status: "APPLIED",
      appliedOn: today,
      history: [{ status: "APPLIED", on: today }],
      canWithdraw: true,
      offer: null,
    });
    expect(list[1]).toMatchObject({
      id: first,
      location: "Chennai",
      status: "OFFERED",
      history: ["APPLIED", "SHORTLISTED", "INTERVIEWED", "OFFERED"].map((status) => ({ status, on: today })),
      canWithdraw: false,
      offer: { offerPackage: 750000, joiningDate: JOINING },
    });
  });

  it("is empty for a student who hasn't applied", async () => {
    expect(await listStudentApplications(prisma, (await student()).STUDENT)).toEqual([]);
  });

  it("takes drives already applied to, withdrawn ones too, out of the drives list", async () => {
    const v = await student();
    await applied(v, await drive(v, { title: "Applied Role" }));
    const withdrawn = await applied(v, await drive(v, { title: "Withdrawn Role" }));
    await withdrawApplication(prisma, v.STUDENT, { applicationId: withdrawn });
    await drive(v, { title: "Open Role" });
    const list = await listStudentDrives(prisma, v.STUDENT, {});
    expect(list.eligible.map((d) => d.title)).toEqual(["Open Role"]);
    expect(list.ineligible.count).toBe(0);
  });
});

describe("the real actions", () => {
  it.each(["RECRUITER", "OFFICER"] as const)("refuse a %s and write nothing", async (role) => {
    const v = await student();
    const driveId = await drive(v);
    const id = await applied(v, await drive(v, { title: "Applied Role" }));
    current.actor = v[role];
    expect(await actions.applyAction(IDLE, form({ driveId }))).toEqual(REFUSED);
    expect(await actions.withdrawAction(IDLE, form({ applicationId: id, confirm: "on" }))).toEqual(REFUSED);
    expect((await applicationsOf(v)).map((a) => [a.driveId === driveId, a.status])).toEqual([[false, "APPLIED"]]);
  });

  it("apply, then go to the student's applications", async () => {
    const v = await student();
    const driveId = await drive(v);
    current.actor = v.STUDENT;
    await expect(actions.applyAction(IDLE, form({ driveId }))).rejects.toThrow(/NEXT_REDIRECT/);
    expect(await applicationsOf(v)).toHaveLength(1);
    // Refusals come back as messages on the form.
    expect(await actions.applyAction(IDLE, form({ driveId }))).toEqual({
      status: "error",
      message: "You have already applied to this drive.",
    });
    const bad = await actions.applyAction(IDLE, form({ driveId: "not-an-id" }));
    expect(bad.status === "error" && Object.keys(bad.fieldErrors ?? {})).toEqual(["driveId"]);
  });

  it("withdraw only with the confirmation ticked", async () => {
    const v = await student();
    const id = await applied(v, await drive(v));
    current.actor = v.STUDENT;
    const unticked = await actions.withdrawAction(IDLE, form({ applicationId: id }));
    expect(unticked.status === "error" && Object.keys(unticked.fieldErrors ?? {})).toEqual(["confirm"]);
    expect((await prisma.application.findUniqueOrThrow({ where: { id } })).status).toBe("APPLIED");
    expect(await actions.withdrawAction(IDLE, form({ applicationId: id, confirm: "on" }))).toEqual({
      status: "ok",
      message: "Application withdrawn.",
    });
    expect((await prisma.application.findUniqueOrThrow({ where: { id } })).status).toBe("WITHDRAWN");
  });
});
