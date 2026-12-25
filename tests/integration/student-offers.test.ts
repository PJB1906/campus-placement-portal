// Accepting and declining an offer (PR 4.3, D18, D19) against a database built from the real
// migrations. Drive approval is the officer's step (Phase 5), so drives are approved by a direct
// update. Applicants reach "offered" through the real recruiter functions. The real exported actions
// are called as every role; only the request plumbing is replaced (getActor, getPrisma, refresh).
// Each test makes its own visitors. All data is synthetic.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { DomainError } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import { runReconciliation } from "../../scripts/lib/reconcile";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { expectPgError, migratedDatabase } from "./helpers/db";
import { drive as makeDrive, JOB, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";
import { holdOpen, outcome, untilWaitingOrDone } from "./helpers/locks";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { changeStage, listJobApplicants, makeOffer, transitionApplication } = await import("@/lib/demo/applications");
const { listStudentDrives, lockOwnStudent, saveStudentDetail } = await import("@/lib/demo/students");
const { acceptOffer, applyToDrive, declineOffer, listStudentApplications, withdrawApplication } =
  await import("@/lib/demo/student-applications");
const actions = await import("@/app/actions/students");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const PROFILE = { branch: "CSE", gradYear: gradYearRange().from + 1, cgpa: 8, skills: ["Python"] };
/** Sixty days from today in India: always inside the offer's 12-month window. */
const JOINING = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);
const IDLE = { status: "idle" } as const;
const REFUSED = { status: "error", message: "Your current role can't do that." };
const ACCEPTED = { status: "ok", message: "Offer accepted." };
const DECLINED = { status: "ok", message: "Offer declined." };
const ANSWERED = /^You have already answered this offer\.$/;
const PLACED = /^You have already accepted another offer\.$/;
const NOT_YOURS = /^That application is not in your demo\.$/;

const visitor = () => makeVisitor(prisma);
const drive = (v: Visitor, job: Partial<typeof JOB> = {}) => makeDrive(prisma, v, job);

async function student(): Promise<Visitor> {
  const v = await visitor();
  await saveStudentDetail(prisma, v.STUDENT, PROFILE);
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

/** Applies to a new drive and returns the application's id. */
async function applied(v: Visitor, title = "Graduate Engineer"): Promise<string> {
  const driveId = await drive(v, { title });
  await applyToDrive(prisma, v.STUDENT, { driveId });
  const app = await prisma.application.findUniqueOrThrow({
    where: { driveId_studentId: { driveId, studentId: v.STUDENT.profileId } },
  });
  return app.id;
}

/** An application the recruiter has taken through the stages to an open offer, by the real functions. */
async function offered(v: Visitor, title = "Graduate Engineer"): Promise<string> {
  const id = await applied(v, title);
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "SHORTLISTED" });
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "INTERVIEWED" });
  await makeOffer(prisma, v.RECRUITER, { applicationId: id, offerPackage: 700000, joiningDate: JOINING });
  return id;
}

async function statusOf(applicationId: string) {
  const app = await prisma.application.findUniqueOrThrow({
    where: { id: applicationId },
    select: { status: true, offer: { select: { status: true } } },
  });
  return [app.status, app.offer?.status ?? null];
}

async function eventsOf(applicationId: string) {
  const events = await prisma.applicationEvent.findMany({ where: { applicationId }, orderBy: { seq: "asc" } });
  return events.map((e) => [e.fromStatus, e.toStatus, e.actorId]);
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

describe("accepting", () => {
  it("moves the application and the offer to accepted together, with the event and an audit row", async () => {
    const v = await student();
    const id = await offered(v);
    expect(await acceptOffer(prisma, v.STUDENT, { applicationId: id })).toEqual(ACCEPTED);

    expect(await statusOf(id)).toEqual(["ACCEPTED", "ACCEPTED"]);
    expect((await eventsOf(id)).at(-1)).toEqual(["OFFERED", "ACCEPTED", v.STUDENT.profileId]);
    const offer = await prisma.offer.findUniqueOrThrow({ where: { applicationId: id } });
    const audits = await prisma.auditLog.findMany({ where: { entity: "offer", entityId: offer.id } });
    // No amounts or dates in the audit log: an offer's terms are personal.
    expect(audits.map((a) => [a.action, a.actorId, a.details])).toEqual([
      ["offer.make", v.RECRUITER.profileId, { applicationId: id }],
      ["offer.accept", v.STUDENT.profileId, { applicationId: id }],
    ]);
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it("refuses a second accepted offer, but still lets the student decline it", async () => {
    const v = await student();
    const first = await offered(v, "First Role");
    const second = await offered(v, "Second Role");
    await acceptOffer(prisma, v.STUDENT, { applicationId: first });

    await expectDomainError(acceptOffer(prisma, v.STUDENT, { applicationId: second }), PLACED);
    expect(await statusOf(second)).toEqual(["OFFERED", "OPEN"]);
    expect(await declineOffer(prisma, v.STUDENT, { applicationId: second })).toEqual(DECLINED);
    expect(await statusOf(second)).toEqual(["DECLINED", "DECLINED"]);
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it("refuses an offer already answered, either way", async () => {
    const v = await student();
    const accepted = await offered(v, "Accepted Role");
    const declined = await offered(v, "Declined Role");
    await acceptOffer(prisma, v.STUDENT, { applicationId: accepted });
    await declineOffer(prisma, v.STUDENT, { applicationId: declined });

    await expectDomainError(acceptOffer(prisma, v.STUDENT, { applicationId: accepted }), ANSWERED);
    await expectDomainError(declineOffer(prisma, v.STUDENT, { applicationId: accepted }), ANSWERED);
    await expectDomainError(acceptOffer(prisma, v.STUDENT, { applicationId: declined }), ANSWERED);
    await expectDomainError(declineOffer(prisma, v.STUDENT, { applicationId: declined }), ANSWERED);
    expect(await statusOf(accepted)).toEqual(["ACCEPTED", "ACCEPTED"]);
    expect(await statusOf(declined)).toEqual(["DECLINED", "DECLINED"]);
  });

  it("refuses an application with no offer yet", async () => {
    const v = await student();
    const id = await applied(v);
    await expectDomainError(acceptOffer(prisma, v.STUDENT, { applicationId: id }), /^This application has no offer\.$/);
    await expectDomainError(
      declineOffer(prisma, v.STUDENT, { applicationId: id }),
      /^This application has no offer\.$/,
    );
    expect(await statusOf(id)).toEqual(["APPLIED", null]);
  });

  it("refuses another visitor's offer, and another role in the same world", async () => {
    const [one, two] = [await student(), await student()];
    const theirs = await offered(two);
    await expectDomainError(acceptOffer(prisma, one.STUDENT, { applicationId: theirs }), NOT_YOURS);
    await expectDomainError(declineOffer(prisma, one.STUDENT, { applicationId: theirs }), NOT_YOURS);
    // The visitor's own recruiter profile is not a student: the profile lock refuses it first.
    const notStudent = /^Your student role is not in your demo\.$/;
    await expectDomainError(acceptOffer(prisma, two.RECRUITER, { applicationId: theirs }), notStudent);
    await expectDomainError(declineOffer(prisma, two.RECRUITER, { applicationId: theirs }), notStudent);
    expect(await statusOf(theirs)).toEqual(["OFFERED", "OPEN"]);
  });

  it("after accepting, refuses new applications and withdrawing, and empties the drives list", async () => {
    const v = await student();
    const id = await offered(v);
    const pending = await applied(v, "Pending Role");
    const open = await drive(v, { title: "Open Role" });
    await acceptOffer(prisma, v.STUDENT, { applicationId: id });

    await expectDomainError(
      applyToDrive(prisma, v.STUDENT, { driveId: open }),
      /^You have accepted an offer, so you can't apply to more drives\.$/,
    );
    await expectDomainError(
      withdrawApplication(prisma, v.STUDENT, { applicationId: id }),
      /^You can't withdraw once you have answered the offer\.$/,
    );
    const list = await listStudentDrives(prisma, v.STUDENT, {});
    expect(list.placed).toBe(true);
    expect(list.eligible).toEqual([]);
    // Other applications stay as they are, for the student to withdraw.
    expect(await withdrawApplication(prisma, v.STUDENT, { applicationId: pending })).toMatchObject({ status: "ok" });
  });

  it("shows the recruiter the student's answer", async () => {
    const v = await student();
    const accepted = await offered(v, "Accepted Role");
    const declined = await offered(v, "Declined Role");
    await acceptOffer(prisma, v.STUDENT, { applicationId: accepted });
    await declineOffer(prisma, v.STUDENT, { applicationId: declined });
    const statuses = [];
    for (const id of [accepted, declined]) {
      const { drive: d } = await prisma.application.findUniqueOrThrow({ where: { id }, select: { drive: true } });
      const [applicant] = (await listJobApplicants(prisma, v.RECRUITER, d.jobId)) ?? [];
      statuses.push([applicant?.status, applicant?.offer?.status]);
    }
    expect(statuses).toEqual([
      ["ACCEPTED", "ACCEPTED"],
      ["DECLINED", "DECLINED"],
    ]);
  });
});

describe("declining", () => {
  it("moves the application and the offer to declined together, with the event and an audit row", async () => {
    const v = await student();
    const id = await offered(v);
    expect(await declineOffer(prisma, v.STUDENT, { applicationId: id })).toEqual(DECLINED);
    expect(await statusOf(id)).toEqual(["DECLINED", "DECLINED"]);
    expect((await eventsOf(id)).at(-1)).toEqual(["OFFERED", "DECLINED", v.STUDENT.profileId]);
    const offer = await prisma.offer.findUniqueOrThrow({ where: { applicationId: id } });
    const audits = await prisma.auditLog.findMany({ where: { action: "offer.decline", entityId: offer.id } });
    expect(audits.map((a) => [a.actorId, a.details])).toEqual([[v.STUDENT.profileId, { applicationId: id }]]);
    // Declining leaves the student free to apply elsewhere.
    expect((await listStudentDrives(prisma, v.STUDENT, {})).placed).toBe(false);
    expect(await runReconciliation(db.client)).toEqual([]);
  });
});

describe("one accepted offer per student, under races", () => {
  it("ends two accepts at once, on different offers, in exactly one", async () => {
    const v = await student();
    const ids = [await offered(v, "First Role"), await offered(v, "Second Role"), await offered(v, "Third Role")];
    const results = await Promise.allSettled(ids.map((id) => acceptOffer(prisma, v.STUDENT, { applicationId: id })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    // The losers get the plain explanation: the profile lock queues them behind the winner.
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect(r.reason).toBeInstanceOf(DomainError);
      expect((r.reason as Error).message).toBe("You have already accepted another offer.");
    }
    const accepted = await prisma.application.count({
      where: { studentId: v.STUDENT.profileId, status: "ACCEPTED" },
    });
    expect(accepted).toBe(1);
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it("ends an accept and a decline at once, on the same offer, in exactly one", async () => {
    const v = await student();
    const id = await offered(v);
    const results = await Promise.allSettled([
      acceptOffer(prisma, v.STUDENT, { applicationId: id }),
      declineOffer(prisma, v.STUDENT, { applicationId: id }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const loser = results.find((r) => r.status === "rejected");
    expect(loser?.reason).toBeInstanceOf(DomainError);
    expect((loser?.reason as Error).message).toBe("You have already answered this offer.");
    expect(await eventsOf(id)).toHaveLength(5); // applied, shortlisted, interviewed, offered, one answer
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it("holds the student's profile lock, the one apply and profile saves take", async () => {
    const v = await student();
    const id = await offered(v);
    // Something holding the offer row makes the accept stop midway, at its offer update.
    const offerHolder = holdOpen(prisma, async (tx) => {
      await tx.$queryRaw`select id from offer where application_id = ${id}::uuid for update`;
    });
    await offerHolder.isHeld;
    const result = outcome(acceptOffer(prisma, v.STUDENT, { applicationId: id }));
    await untilWaitingOrDone(db.client, result);
    // Midway, the accept holds the profile. "No key update" ignores the foreign-key locks that
    // writing the event takes, so only the profile lock itself makes this fail.
    const profile = db.client.query(`select id from profile where id = $1 for no key update nowait`, [
      v.STUDENT.profileId,
    ]);
    await expect(profile).rejects.toMatchObject({ code: "55P03" }); // lock_not_available
    offerHolder.release();
    await offerHolder.done;
    expect(await result).toBe("done");
  });

  it("waits for a profile change in progress", async () => {
    const v = await student();
    const id = await offered(v);
    const save = holdOpen(prisma, (tx) => lockOwnStudent(tx, v.STUDENT));
    await save.isHeld;
    const result = outcome(acceptOffer(prisma, v.STUDENT, { applicationId: id }));
    await untilWaitingOrDone(db.client, result);
    expect(await statusOf(id)).toEqual(["OFFERED", "OPEN"]);
    save.release();
    await save.done;
    expect(await result).toBe("done");
  });

  it("doesn't deadlock with an apply that is waiting for its job, and the apply goes first", async () => {
    const v = await student();
    const id = await offered(v, "Offered Role");
    const driveId = await drive(v, { title: "New Role" });
    const { jobId } = await prisma.drive.findUniqueOrThrow({ where: { id: driveId } });
    // A writer of the job's drives holds the job lock (D17), so the apply holds the profile and waits.
    const writer = holdOpen(prisma, async (tx) => {
      await tx.$queryRaw`select id from job where id = ${jobId}::uuid for update`;
    });
    await writer.isHeld;
    const applying = outcome(applyToDrive(prisma, v.STUDENT, { driveId }));
    await untilWaitingOrDone(db.client, applying);
    // The accept queues on the profile lock the apply holds; it never takes the job lock.
    const accepting = outcome(acceptOffer(prisma, v.STUDENT, { applicationId: id }));
    // Released only once both are waiting: the apply for the job, the accept for the profile.
    await untilWaitingOrDone(db.client, accepting, 2);
    expect(await statusOf(id)).toEqual(["OFFERED", "OPEN"]);
    writer.release();
    await writer.done;
    expect([await applying, await accepting]).toEqual(["done", "done"]);
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it("refuses an apply that waited behind an accept, once the accept commits", async () => {
    const v = await student();
    const id = await offered(v, "Offered Role");
    const driveId = await drive(v, { title: "New Role" });
    // What acceptOffer does, held open: the profile lock, then the move and the offer.
    const accept = holdOpen(prisma, async (tx) => {
      await lockOwnStudent(tx, v.STUDENT);
      const move = { applicationId: id, from: "OFFERED", to: "ACCEPTED", role: "STUDENT" } as const;
      await transitionApplication(tx, { ...move, actorId: v.STUDENT.profileId });
      await tx.offer.update({ where: { applicationId: id }, data: { status: "ACCEPTED" } });
    });
    await accept.isHeld;
    const applying = outcome(applyToDrive(prisma, v.STUDENT, { driveId }));
    await untilWaitingOrDone(db.client, applying);
    accept.release();
    await accept.done;
    const err = await applying;
    expect(err).toBeInstanceOf(DomainError);
    expect((err as Error).message).toBe("You have accepted an offer, so you can't apply to more drives.");
  });

  it("is also a database rule: a second accepted application is refused (0005)", async () => {
    const v = await student();
    const first = await offered(v, "First Role");
    const second = await offered(v, "Second Role");
    await acceptOffer(prisma, v.STUDENT, { applicationId: first });
    // Straight to the database, skipping the app's lock and check.
    await expectPgError(db.client, `update application set status = 'ACCEPTED' where id = $1`, [second], "23505");
    expect(await statusOf(second)).toEqual(["OFFERED", "OPEN"]);
  });

  it("turns the database rule into the plain message if it is ever hit", async () => {
    const v = await student();
    const first = await offered(v, "First Role");
    const second = await offered(v, "Second Role");
    // A first accept that skipped the offer update (so isPlaced, which counts offers, says no).
    await prisma.$transaction((tx) =>
      transitionApplication(tx, {
        applicationId: first,
        from: "OFFERED",
        to: "ACCEPTED",
        role: "STUDENT",
        actorId: v.STUDENT.profileId,
      }),
    );
    await expectDomainError(acceptOffer(prisma, v.STUDENT, { applicationId: second }), PLACED);
    expect(await statusOf(second)).toEqual(["OFFERED", "OPEN"]);
    // Finish the first accept, so later reconciliation checks of this database stay clean.
    await prisma.offer.update({ where: { applicationId: first }, data: { status: "ACCEPTED" } });
    expect(await runReconciliation(db.client)).toEqual([]);
  });
});

describe("the student's applications", () => {
  it("show each offer's status, and whether it can still be accepted", async () => {
    const v = await student();
    const accepted = await offered(v, "Accepted Role");
    const other = await offered(v, "Other Role");
    const before = await listStudentApplications(prisma, v.STUDENT);
    expect(before.map((a) => [a.id, a.offer])).toEqual([
      [other, { offerPackage: 700000, joiningDate: JOINING, status: "OPEN", canAccept: true }],
      [accepted, { offerPackage: 700000, joiningDate: JOINING, status: "OPEN", canAccept: true }],
    ]);

    await acceptOffer(prisma, v.STUDENT, { applicationId: accepted });
    const after = await listStudentApplications(prisma, v.STUDENT);
    expect(after.map((a) => [a.id, a.status, a.offer?.status, a.offer?.canAccept])).toEqual([
      [other, "OFFERED", "OPEN", false],
      [accepted, "ACCEPTED", "ACCEPTED", false],
    ]);
  });
});

describe("the real actions", () => {
  it.each(["RECRUITER", "OFFICER"] as const)("refuse a %s and write nothing", async (role) => {
    const v = await student();
    const id = await offered(v);
    current.actor = v[role];
    expect(await actions.acceptOfferAction(IDLE, form({ applicationId: id, confirm: "on" }))).toEqual(REFUSED);
    expect(await actions.declineOfferAction(IDLE, form({ applicationId: id, confirm: "on" }))).toEqual(REFUSED);
    expect(await statusOf(id)).toEqual(["OFFERED", "OPEN"]);
  });

  it("accept only if that is confirmed", async () => {
    const v = await student();
    const id = await offered(v);
    current.actor = v.STUDENT;
    const unconfirmed = await actions.acceptOfferAction(IDLE, form({ applicationId: id }));
    expect(unconfirmed.status === "error" && Object.keys(unconfirmed.fieldErrors ?? {})).toEqual(["confirm"]);
    expect(await statusOf(id)).toEqual(["OFFERED", "OPEN"]);
    expect(await actions.acceptOfferAction(IDLE, form({ applicationId: id, confirm: "on" }))).toEqual(ACCEPTED);
    // Refusals come back as messages on the form.
    expect(await actions.acceptOfferAction(IDLE, form({ applicationId: id, confirm: "on" }))).toEqual({
      status: "error",
      message: "You have already answered this offer.",
    });
  });

  it("decline only if that is confirmed", async () => {
    const v = await student();
    const id = await offered(v);
    current.actor = v.STUDENT;
    const unconfirmed = await actions.declineOfferAction(IDLE, form({ applicationId: id }));
    expect(unconfirmed.status === "error" && Object.keys(unconfirmed.fieldErrors ?? {})).toEqual(["confirm"]);
    expect(await statusOf(id)).toEqual(["OFFERED", "OPEN"]);
    expect(await actions.declineOfferAction(IDLE, form({ applicationId: id, confirm: "on" }))).toEqual(DECLINED);
    expect(await statusOf(id)).toEqual(["DECLINED", "DECLINED"]);
  });
});
