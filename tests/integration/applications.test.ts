// Applicants, stage changes and offers (PR 3.2) against a database built from the real migrations.
// These students have no profile, so applications are created with the same function the apply
// flow uses (the row plus its APPLIED event), without the apply flow's eligibility check. Drive
// approval is Phase 5, so drives are approved by a direct update. The real exported actions are
// called as every role; only the request plumbing is replaced (getActor, getPrisma, refresh). All
// data is synthetic.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import type { ApplicationStatus } from "@/generated/prisma/enums";
import type { Actor } from "@/lib/auth/action-core";
import { DomainError } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import { todayInIndia } from "@/lib/validation";
import { runReconciliation } from "../../scripts/lib/reconcile";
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
const { changeStage, countApplicants, createApplication, listJobApplicants, makeOffer } =
  await import("@/lib/demo/applications");
const { acceptOffer, declineOffer, withdrawApplication } = await import("@/lib/demo/student-applications");
const actions = await import("@/app/actions/applications");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const asha = randomUUID();
const bala = randomUUID();
const actor = {} as Record<"asha" | "bala", Record<"STUDENT" | "RECRUITER" | "OFFICER", Actor>>;
const collegeOf = {} as Record<"asha" | "bala", string>;

const JOB = {
  title: "Graduate Engineer",
  description: "Build and test backend services.",
  location: "Pune",
  minPackage: 600000,
  maxPackage: 900000,
  minCgpa: 0,
  branches: [],
};
/** Sixty days from today in India: always inside the 12-month window. */
const JOINING = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);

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

/** A new job with an approved drive at the visitor's college, and their student's application to it. */
async function applicationFor(
  who: "asha" | "bala",
  title = "Graduate Engineer",
): Promise<{ jobId: string; driveId: string; id: string }> {
  const jobId = await createJob(prisma, actor[who].RECRUITER, { ...JOB, title });
  await requestDrives(prisma, actor[who].RECRUITER, { jobId, collegeIds: [collegeOf[who]] });
  const drive = await prisma.drive.update({
    where: { id: (await prisma.drive.findFirstOrThrow({ where: { jobId } })).id },
    data: { status: "APPROVED" }, // the officer's step (Phase 5)
  });
  const studentId = actor[who].STUDENT.profileId;
  const id = await prisma.$transaction((tx) => createApplication(tx, { driveId: drive.id, studentId }));
  return { jobId, driveId: drive.id, id };
}

async function eventsOf(applicationId: string) {
  const events = await prisma.applicationEvent.findMany({ where: { applicationId }, orderBy: { seq: "asc" } });
  return events.map((e) => [e.fromStatus, e.toStatus, e.actorId]);
}

async function statusOf(applicationId: string): Promise<ApplicationStatus> {
  return (await prisma.application.findUniqueOrThrow({ where: { id: applicationId } })).status;
}

/** Moves an application along the recruiter's path up to (and including) `to`. */
async function moveTo(who: "asha" | "bala", id: string, to: "SHORTLISTED" | "INTERVIEWED") {
  await changeStage(prisma, actor[who].RECRUITER, { applicationId: id, to: "SHORTLISTED" });
  if (to === "INTERVIEWED") await changeStage(prisma, actor[who].RECRUITER, { applicationId: id, to: "INTERVIEWED" });
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  current.prisma = prisma;
  for (const [who, id] of [
    ["asha", asha],
    ["bala", bala],
  ] as const) {
    await createOfficer(prisma, id, { fullName: "Test Officer", collegeName: "Sunrise College", city: "Pune" });
    await createRecruiter(prisma, id, { fullName: "Test Recruiter", companyName: "Example Labs" });
    const [college] = await listWorldColleges(prisma, id);
    collegeOf[who] = college!.id;
    await createStudent(prisma, id, { fullName: `Test Student ${who}`, collegeId: college!.id });
    actor[who] = {
      STUDENT: (await loadActor(prisma, id, "STUDENT"))!,
      RECRUITER: (await loadActor(prisma, id, "RECRUITER"))!,
      OFFICER: (await loadActor(prisma, id, "OFFICER"))!,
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

describe("the applicant list", () => {
  it("shows the applicants of the recruiter's own job with what the recruiter can do next", async () => {
    const { jobId, id } = await applicationFor("asha");
    const applicants = await listJobApplicants(prisma, actor.asha.RECRUITER, jobId);
    expect(applicants).toEqual([
      expect.objectContaining({
        id,
        studentName: "Test Student asha",
        collegeName: "Sunrise College",
        status: "APPLIED",
        next: ["SHORTLISTED", "REJECTED"],
        offer: null,
      }),
    ]);
  });

  it("shows the profile a student has now, and nothing for a student without one", async () => {
    const { jobId } = await applicationFor("bala");
    const profile = async () => {
      const [a] = (await listJobApplicants(prisma, actor.bala.RECRUITER, jobId))!;
      return { branch: a!.branch, cgpa: a!.cgpa, gradYear: a!.gradYear, skills: a!.skills };
    };
    expect(await profile()).toEqual({ branch: null, cgpa: null, gradYear: null, skills: [] });
    const detail = { branch: "CSE", cgpa: 8.25, gradYear: 2027, skills: ["Python", "SQL"] };
    await prisma.studentDetail.create({ data: { profileId: actor.bala.STUDENT.profileId, ...detail } });
    expect(await profile()).toEqual(detail);
  });

  it("leaves out the year and skills, which a student may still change, once it has ended without a hire", async () => {
    const detail = { branch: "CSE", cgpa: 8.25, gradYear: 2027, skills: ["Python", "SQL"] };
    const profileId = actor.bala.STUDENT.profileId;
    await prisma.studentDetail.upsert({ where: { profileId }, create: { profileId, ...detail }, update: detail });
    const shownAfter = async (end: "reject" | "withdraw" | "decline" | "accept") => {
      const { jobId, id } = await applicationFor("bala");
      const application = { applicationId: id };
      if (end === "reject") {
        await changeStage(prisma, actor.bala.RECRUITER, { ...application, to: "REJECTED" });
      } else if (end === "withdraw") {
        await withdrawApplication(prisma, actor.bala.STUDENT, application);
      } else {
        await moveTo("bala", id, "INTERVIEWED");
        const offer = { offerPackage: 700000, joiningDate: JOINING };
        await makeOffer(prisma, actor.bala.RECRUITER, { ...application, ...offer });
        await (end === "accept" ? acceptOffer : declineOffer)(prisma, actor.bala.STUDENT, application);
      }
      const [a] = (await listJobApplicants(prisma, actor.bala.RECRUITER, jobId))!;
      return { branch: a!.branch, cgpa: a!.cgpa, gradYear: a!.gradYear, skills: a!.skills };
    };
    const lockedOnly = { ...detail, gradYear: null, skills: [] };
    expect(await shownAfter("reject")).toEqual(lockedOnly);
    expect(await shownAfter("withdraw")).toEqual(lockedOnly);
    expect(await shownAfter("decline")).toEqual(lockedOnly);
    expect(await shownAfter("accept")).toEqual(detail);
  });

  it("never shows another visitor's applicants", async () => {
    const { jobId } = await applicationFor("bala", "Private Role");
    expect(await listJobApplicants(prisma, actor.asha.RECRUITER, jobId)).toBeNull();
    expect(await listJobApplicants(prisma, actor.bala.RECRUITER, jobId)).toHaveLength(1);
  });
});

describe("the applicant counts", () => {
  it("count the applicants of each drive by status, for the recruiter's own jobs only", async () => {
    const fresh = await applicationFor("asha");
    const moved = await applicationFor("asha", "Data Analyst");
    await moveTo("asha", moved.id, "INTERVIEWED");
    const foreign = await applicationFor("bala", "Private Role");

    const counts = await countApplicants(prisma, actor.asha.RECRUITER);
    const of = (driveId: string) => counts.filter((c) => c.driveId === driveId);
    expect(of(fresh.driveId)).toEqual([{ driveId: fresh.driveId, status: "APPLIED", count: 1 }]);
    expect(of(moved.driveId)).toEqual([{ driveId: moved.driveId, status: "INTERVIEWED", count: 1 }]);
    expect(of(foreign.driveId)).toEqual([]);
  });

  it("are refused to a role without a company", async () => {
    for (const role of ["STUDENT", "OFFICER"] as const) {
      await expectDomainError(countApplicants(prisma, actor.asha[role]), /has no company/);
    }
  });
});

describe("stage changes", () => {
  it("shortlists through the state machine, writing the status and its event together", async () => {
    const { id } = await applicationFor("asha");
    const result = await changeStage(prisma, actor.asha.RECRUITER, { applicationId: id, to: "SHORTLISTED" });
    expect(result).toEqual({ status: "ok", message: "Moved to Shortlisted." });
    expect(await statusOf(id)).toBe("SHORTLISTED");
    const student = actor.asha.STUDENT.profileId;
    const recruiter = actor.asha.RECRUITER.profileId;
    expect(await eventsOf(id)).toEqual([
      [null, "APPLIED", student],
      ["APPLIED", "SHORTLISTED", recruiter],
    ]);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: "application", entityId: id } });
    expect(audit).toMatchObject({ action: "application.stage", actorId: recruiter });
    expect(audit.details).toEqual({ from: "APPLIED", to: "SHORTLISTED" });
  });

  it("rejects an applicant from any stage before an offer", async () => {
    for (const stage of [null, "SHORTLISTED", "INTERVIEWED"] as const) {
      const { id } = await applicationFor("asha");
      if (stage) await moveTo("asha", id, stage);
      await changeStage(prisma, actor.asha.RECRUITER, { applicationId: id, to: "REJECTED" });
      expect(await statusOf(id)).toBe("REJECTED");
    }
  });

  it.each([
    ["skip shortlisting", [], "INTERVIEWED"],
    ["go back a stage", ["SHORTLISTED", "INTERVIEWED"], "SHORTLISTED"],
    ["move a rejected applicant", ["REJECTED"], "SHORTLISTED"],
    ["reject after an offer", ["SHORTLISTED", "INTERVIEWED", "OFFER"], "REJECTED"],
  ] as const)("refuses to %s and writes nothing", async (_label, path, to) => {
    const { id } = await applicationFor("asha");
    for (const step of path) {
      if (step === "OFFER") {
        await makeOffer(prisma, actor.asha.RECRUITER, {
          applicationId: id,
          offerPackage: 700000,
          joiningDate: JOINING,
        });
      } else {
        await changeStage(prisma, actor.asha.RECRUITER, { applicationId: id, to: step });
      }
    }
    const before = { status: await statusOf(id), events: await eventsOf(id) };
    await expectDomainError(changeStage(prisma, actor.asha.RECRUITER, { applicationId: id, to }), /can't move/);
    expect({ status: await statusOf(id), events: await eventsOf(id) }).toEqual(before);
  });

  it("refuses a withdrawn application", async () => {
    const { id } = await applicationFor("asha");
    await withdrawApplication(prisma, actor.asha.STUDENT, { applicationId: id }); // the student's step (PR 4.2)
    await expectDomainError(
      changeStage(prisma, actor.asha.RECRUITER, { applicationId: id, to: "SHORTLISTED" }),
      /can't move/,
    );
  });

  it("does not let one visitor's recruiter touch another visitor's applicant", async () => {
    const { id } = await applicationFor("bala");
    await expectDomainError(
      changeStage(prisma, actor.asha.RECRUITER, { applicationId: id, to: "REJECTED" }),
      /not in your demo/,
    );
    await expectDomainError(
      makeOffer(prisma, actor.asha.RECRUITER, { applicationId: id, offerPackage: 700000, joiningDate: JOINING }),
      /not in your demo/,
    );
    await expectDomainError(
      changeStage(prisma, actor.asha.RECRUITER, { applicationId: randomUUID(), to: "REJECTED" }),
      /not in your demo/,
    );
    expect(await statusOf(id)).toBe("APPLIED");
    expect(await eventsOf(id)).toHaveLength(1);
  });

  it("turns racing copies of the same move into exactly one move", async () => {
    for (let round = 0; round < 5; round++) {
      const { id } = await applicationFor("asha");
      const input = { applicationId: id, to: "SHORTLISTED" } as const;
      const results = await Promise.allSettled([1, 2, 3].map(() => changeStage(prisma, actor.asha.RECRUITER, input)));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(DomainError);
      expect(await eventsOf(id)).toHaveLength(2);
    }
  });

  it("keeps the event chain unbroken when different moves race", async () => {
    // A shortlist and a rejection may both apply, one after the other (APPLIED -> SHORTLISTED -> REJECTED
    // is allowed), but never two moves from the same status.
    for (let round = 0; round < 5; round++) {
      const { id } = await applicationFor("asha");
      await Promise.allSettled(
        (["SHORTLISTED", "REJECTED", "SHORTLISTED"] as const).map((to) =>
          changeStage(prisma, actor.asha.RECRUITER, { applicationId: id, to }),
        ),
      );
      const events = await eventsOf(id);
      for (let i = 1; i < events.length; i++) expect(events[i]![0]).toBe(events[i - 1]![1]);
      expect(await statusOf(id)).toBe(events.at(-1)![1]);
    }
  });

  it("refuses moves on a drive that was neither approved nor closed, and allows them on a closed one", async () => {
    const rejected = await applicationFor("asha");
    await prisma.drive.update({ where: { id: rejected.driveId }, data: { status: "REJECTED" } });
    await expectDomainError(
      changeStage(prisma, actor.asha.RECRUITER, { applicationId: rejected.id, to: "SHORTLISTED" }),
      /drive is not open/,
    );
    expect(await eventsOf(rejected.id)).toHaveLength(1);

    const closed = await applicationFor("asha");
    await prisma.drive.update({ where: { id: closed.driveId }, data: { status: "CLOSED" } });
    await changeStage(prisma, actor.asha.RECRUITER, { applicationId: closed.id, to: "SHORTLISTED" });
    expect(await statusOf(closed.id)).toBe("SHORTLISTED");
  });
});

describe("offers", () => {
  it("creates the offer with the move to Offered, in one transaction", async () => {
    const { jobId, id } = await applicationFor("asha");
    await moveTo("asha", id, "INTERVIEWED");
    const result = await makeOffer(prisma, actor.asha.RECRUITER, {
      applicationId: id,
      offerPackage: 750000,
      joiningDate: JOINING,
    });
    expect(result).toEqual({ status: "ok", message: "Offer made." });
    expect(await statusOf(id)).toBe("OFFERED");
    const offer = await prisma.offer.findUniqueOrThrow({ where: { applicationId: id } });
    expect(offer.status).toBe("OPEN");
    expect(offer.package.toNumber()).toBe(750000);
    expect(offer.joiningDate.toISOString().slice(0, 10)).toBe(JOINING);
    expect((await eventsOf(id)).map(([from, to]) => [from, to])).toEqual([
      [null, "APPLIED"],
      ["APPLIED", "SHORTLISTED"],
      ["SHORTLISTED", "INTERVIEWED"],
      ["INTERVIEWED", "OFFERED"],
    ]);
    const [applicant] = (await listJobApplicants(prisma, actor.asha.RECRUITER, jobId))!;
    expect(applicant).toMatchObject({
      status: "OFFERED",
      next: [],
      offer: { offerPackage: 750000, joiningDate: JOINING, status: "OPEN" },
    });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: "offer", entityId: offer.id } });
    expect(audit.details).toEqual({ applicationId: id });
  });

  it.each([
    ["below the job's range", 599999],
    ["above the job's range", 900001],
  ])("refuses a package %s and writes nothing", async (_label, offerPackage) => {
    const { id } = await applicationFor("asha");
    await moveTo("asha", id, "INTERVIEWED");
    await expectDomainError(
      makeOffer(prisma, actor.asha.RECRUITER, { applicationId: id, offerPackage, joiningDate: JOINING }),
      /between ₹6,00,000 and ₹9,00,000/,
    );
    expect(await statusOf(id)).toBe("INTERVIEWED");
    expect(await prisma.offer.count({ where: { applicationId: id } })).toBe(0);
    expect(await eventsOf(id)).toHaveLength(3);
  });

  it("accepts the ends of the job's range", async () => {
    for (const offerPackage of [600000, 900000]) {
      const { id } = await applicationFor("asha");
      await moveTo("asha", id, "INTERVIEWED");
      await makeOffer(prisma, actor.asha.RECRUITER, { applicationId: id, offerPackage, joiningDate: JOINING });
      expect(await statusOf(id)).toBe("OFFERED");
    }
  });

  it("refuses an offer before the interview stage, writing no offer", async () => {
    const { id } = await applicationFor("asha");
    await expectDomainError(
      makeOffer(prisma, actor.asha.RECRUITER, { applicationId: id, offerPackage: 700000, joiningDate: JOINING }),
      /can't move/,
    );
    expect(await prisma.offer.count({ where: { applicationId: id } })).toBe(0);
  });

  it("turns racing offers into one offer and one event", async () => {
    const { id } = await applicationFor("asha");
    await moveTo("asha", id, "INTERVIEWED");
    const input = { applicationId: id, offerPackage: 700000, joiningDate: JOINING };
    const results = await Promise.allSettled([1, 2, 3].map(() => makeOffer(prisma, actor.asha.RECRUITER, input)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(DomainError);
    expect(await prisma.offer.count({ where: { applicationId: id } })).toBe(1);
    expect(await eventsOf(id)).toHaveLength(4);
  });
});

describe("the real application actions", () => {
  it.each(["STUDENT", "OFFICER"] as const)(
    "refuses stage changes and offers for a %s and changes nothing",
    async (role) => {
      const { id } = await applicationFor("asha");
      const second = await applicationFor("asha");
      await moveTo("asha", second.id, "INTERVIEWED");
      current.actor = actor.asha[role];
      expect(await actions.changeStageAction(IDLE, form({ applicationId: id, to: "SHORTLISTED" }))).toEqual(REFUSED);
      expect(
        await actions.makeOfferAction(
          IDLE,
          form({ applicationId: second.id, offerPackage: "700000", joiningDate: JOINING }),
        ),
      ).toEqual(REFUSED);
      expect(await statusOf(id)).toBe("APPLIED");
      expect(await statusOf(second.id)).toBe("INTERVIEWED");
      expect(await prisma.offer.count({ where: { applicationId: second.id } })).toBe(0);
    },
  );

  it("lets the recruiter move an applicant and make an offer through the actions", async () => {
    const { id } = await applicationFor("asha");
    current.actor = actor.asha.RECRUITER;
    for (const to of ["SHORTLISTED", "INTERVIEWED"]) {
      expect((await actions.changeStageAction(IDLE, form({ applicationId: id, to }))).status).toBe("ok");
    }
    const offered = await actions.makeOfferAction(
      IDLE,
      form({ applicationId: id, offerPackage: "800000", joiningDate: JOINING }),
    );
    expect(offered).toEqual({ status: "ok", message: "Offer made." });
    expect(await statusOf(id)).toBe("OFFERED");
  });

  it("returns field errors for a bad offer, and a plain message for a refused move, writing nothing", async () => {
    const { id } = await applicationFor("asha");
    await moveTo("asha", id, "INTERVIEWED");
    current.actor = actor.asha.RECRUITER;
    const bad = await actions.makeOfferAction(
      IDLE,
      form({ applicationId: id, offerPackage: "", joiningDate: "2000-01-01" }),
    );
    expect(bad.status === "error" && Object.keys(bad.fieldErrors ?? {}).sort()).toEqual([
      "joiningDate",
      "offerPackage",
    ]);
    const outOfRange = await actions.makeOfferAction(
      IDLE,
      form({ applicationId: id, offerPackage: "100000", joiningDate: JOINING }),
    );
    expect(outOfRange).toEqual({
      status: "error",
      message: "The package must be between ₹6,00,000 and ₹9,00,000 a year, the job's range.",
    });
    const backwards = await actions.changeStageAction(IDLE, form({ applicationId: id, to: "SHORTLISTED" }));
    expect(backwards).toEqual({
      status: "error",
      message: "This applicant can't move from Interviewed to Shortlisted.",
    });
    expect(await statusOf(id)).toBe("INTERVIEWED");
    expect(await prisma.offer.count({ where: { applicationId: id } })).toBe(0);
  });

  it("rejects only if that is confirmed", async () => {
    const { id } = await applicationFor("asha");
    current.actor = actor.asha.RECRUITER;
    const unconfirmed = await actions.changeStageAction(IDLE, form({ applicationId: id, to: "REJECTED" }));
    expect(unconfirmed.status === "error" && unconfirmed.fieldErrors?.confirm).toEqual([
      "Please confirm that you want to reject this applicant.",
    ]);
    expect(await statusOf(id)).toBe("APPLIED");
    const confirmed = await actions.changeStageAction(IDLE, form({ applicationId: id, to: "REJECTED", confirm: "on" }));
    expect(confirmed.status).toBe("ok");
    expect(await statusOf(id)).toBe("REJECTED");
  });
});

// Last, so it covers every flow above.
describe("reconciliation", () => {
  it("finds the records consistent after every flow in this file", async () => {
    expect(await runReconciliation(db.client)).toEqual([]);
  });
});
