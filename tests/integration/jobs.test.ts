// Jobs and drive requests (PR 3.1) against a database built from the real migrations: the domain
// rules, world isolation between two visitors, and the real exported actions called as every role.
// Only the request plumbing is replaced (getActor, getPrisma, refresh, the message for the next page). All data is
// synthetic.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import type { Actor } from "@/lib/auth/action-core";
import { DomainError } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown, leaveMessage: vi.fn() }));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/messages-next", () => ({ leaveMessage: current.leaveMessage }));

const { createOfficer, createRecruiter, createStudent, listWorldColleges, loadActor } =
  await import("@/lib/demo/world");
const { createJob, deleteJob, getCompanyJob, listCompanyJobs, requestDrives, updateJob } =
  await import("@/lib/demo/jobs");
const actions = await import("@/app/actions/jobs");

let db: ThrowawayDatabase;
let prisma: PrismaClient;
let realCollegeId = "";

// Two visitors, each with all three roles in their own world.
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
  minCgpa: 7,
  branches: ["CSE", "IT"],
};

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const item of [v].flat()) data.append(k, item);
  return data;
}
const IDLE = { status: "idle" } as const;
const REFUSED = { status: "error", message: "Your current role can't do that." };

async function expectDomainError(promise: Promise<unknown>, message: RegExp) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toThrow(message);
}

async function newJob(who: "asha" | "bala", overrides: Partial<typeof JOB> = {}): Promise<string> {
  await createJob(prisma, actor[who].RECRUITER, { ...JOB, ...overrides });
  const jobs = await listCompanyJobs(prisma, actor[who].RECRUITER);
  return jobs[0]!.id; // newest first
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  current.prisma = prisma;
  const real = await db.client.query<{ id: string }>(
    `insert into college (name, city, kind) values ('Example Benchmark Institute', 'Chennai', 'BENCHMARK') returning id`,
  );
  realCollegeId = real.rows[0]!.id;
  for (const [who, id] of [
    ["asha", asha],
    ["bala", bala],
  ] as const) {
    await createOfficer(prisma, id, { fullName: "Test Officer", collegeName: "Sunrise College", city: "Pune" });
    await createRecruiter(prisma, id, { fullName: "Test Recruiter", companyName: "Example Labs" });
    const [college] = await listWorldColleges(prisma, id);
    collegeOf[who] = college!.id;
    await createStudent(prisma, id, { fullName: "Test Student", collegeId: college!.id });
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

describe("jobs", () => {
  it("creates a job for the recruiter's own company, and audits it without its text", async () => {
    const id = await newJob("asha");
    const job = await prisma.job.findUniqueOrThrow({ where: { id } });
    expect(job).toMatchObject({
      companyId: actor.asha.RECRUITER.companyId,
      createdBy: actor.asha.RECRUITER.profileId,
      title: "Graduate Engineer",
      allowedBranches: ["CSE", "IT"],
    });
    expect(job.minPackage.toNumber()).toBe(600000);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: "job", entityId: id } });
    expect(audit.action).toBe("job.create");
    expect(JSON.stringify(audit.details)).not.toContain("Graduate Engineer");
  });

  it("lists only the recruiter's own company's jobs", async () => {
    await newJob("bala", { title: "Data Analyst" });
    expect((await listCompanyJobs(prisma, actor.asha.RECRUITER)).map((j) => j.title)).not.toContain("Data Analyst");
    expect((await listCompanyJobs(prisma, actor.bala.RECRUITER)).map((j) => j.title)).toContain("Data Analyst");
  });

  it("does not show, change or delete another visitor's job", async () => {
    const balaJob = await newJob("bala", { title: "Private Role" });
    expect(await getCompanyJob(prisma, actor.asha.RECRUITER, balaJob)).toBeNull();
    await expectDomainError(
      updateJob(prisma, actor.asha.RECRUITER, { ...JOB, jobId: balaJob, title: "Hijacked" }),
      /not in your demo/,
    );
    await expectDomainError(deleteJob(prisma, actor.asha.RECRUITER, { jobId: balaJob }), /not in your demo/);
    expect((await prisma.job.findUniqueOrThrow({ where: { id: balaJob } })).title).toBe("Private Role");
  });

  it("updates every field while no drive is approved", async () => {
    const id = await newJob("asha");
    await updateJob(prisma, actor.asha.RECRUITER, {
      ...JOB,
      jobId: id,
      title: "Senior Engineer",
      minPackage: 700000,
      minCgpa: 8,
      branches: [],
    });
    const job = await prisma.job.findUniqueOrThrow({ where: { id } });
    expect(job.title).toBe("Senior Engineer");
    expect(job.minCgpa.toNumber()).toBe(8);
    expect(job.allowedBranches).toEqual([]);
  });

  it("locks package, CGPA and branches once a drive is approved, but not the title", async () => {
    const id = await newJob("asha");
    await requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha] });
    await prisma.drive.updateMany({ where: { jobId: id }, data: { status: "APPROVED" } }); // the officer's step (Phase 5)

    for (const change of [{ minPackage: 650000 }, { maxPackage: 950000 }, { minCgpa: 6 }, { branches: ["CSE"] }]) {
      await expectDomainError(updateJob(prisma, actor.asha.RECRUITER, { ...JOB, ...change, jobId: id }), /locked/);
    }
    await updateJob(prisma, actor.asha.RECRUITER, { ...JOB, jobId: id, title: "Renamed After Approval" });
    expect((await prisma.job.findUniqueOrThrow({ where: { id } })).title).toBe("Renamed After Approval");
  });

  it("keeps the rules locked after an approved drive is closed, and treats reordered branches as unchanged", async () => {
    const id = await newJob("asha");
    await requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha] });
    await prisma.drive.updateMany({ where: { jobId: id }, data: { status: "CLOSED" } });
    await expectDomainError(updateJob(prisma, actor.asha.RECRUITER, { ...JOB, jobId: id, minCgpa: 5 }), /locked/);
    const result = await updateJob(prisma, actor.asha.RECRUITER, { ...JOB, jobId: id, branches: ["IT", "CSE"] });
    expect(result.status).toBe("ok");
  });

  it("never leaves a job deleted with a drive, or a drive without its job, when delete and request race", async () => {
    for (let round = 0; round < 5; round++) {
      const id = await newJob("asha", { title: `Race ${round}` });
      const results = await Promise.allSettled([
        deleteJob(prisma, actor.asha.RECRUITER, { jobId: id }),
        requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha] }),
      ]);
      for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(DomainError);
      const jobLeft = await prisma.job.count({ where: { id } });
      const drives = await prisma.drive.count({ where: { jobId: id } });
      // Exactly one of them won: either the job is gone (and so are its drives), or it has its drive.
      expect([jobLeft, drives]).toEqual(jobLeft === 0 ? [0, 0] : [1, 1]);
    }
  });

  it("deletes a job only while it has no drives", async () => {
    const free = await newJob("asha");
    await deleteJob(prisma, actor.asha.RECRUITER, { jobId: free });
    expect(await prisma.job.count({ where: { id: free } })).toBe(0);

    const withDrive = await newJob("asha");
    await requestDrives(prisma, actor.asha.RECRUITER, { jobId: withDrive, collegeIds: [collegeOf.asha] });
    await expectDomainError(deleteJob(prisma, actor.asha.RECRUITER, { jobId: withDrive }), /drive/);
    expect(await prisma.job.count({ where: { id: withDrive } })).toBe(1);
  });
});

describe("drive requests", () => {
  it("requests a drive at a college in the visitor's own world", async () => {
    const id = await newJob("asha");
    await requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha] });
    const drives = await prisma.drive.findMany({ where: { jobId: id } });
    expect(drives).toHaveLength(1);
    expect(drives[0]).toMatchObject({ collegeId: collegeOf.asha, status: "REQUESTED", approvedBy: null });
    const seen = async () => (await getCompanyJob(prisma, actor.asha.RECRUITER, id))!.drives;
    expect((await seen()).map((d) => [d.collegeName, d.status, d.driveDate])).toEqual([
      ["Sunrise College", "REQUESTED", null],
    ]);
    // The recruiter also sees the date the officer sets.
    await prisma.drive.update({ where: { id: drives[0]!.id }, data: { driveDate: new Date("2027-07-01T00:00:00Z") } });
    expect((await seen()).map((d) => d.driveDate)).toEqual(["2027-07-01"]);
  });

  it("refuses another visitor's college and a real college", async () => {
    const id = await newJob("asha");
    for (const collegeId of [collegeOf.bala, realCollegeId, randomUUID()]) {
      await expectDomainError(
        requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeId] }),
        /your demo/,
      );
    }
    expect(await prisma.drive.count({ where: { jobId: id } })).toBe(0);
  });

  it("refuses a second open request for the same job and college, but allows one after a rejection", async () => {
    const id = await newJob("asha");
    await requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha] });
    await expectDomainError(
      requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha] }),
      /already/,
    );
    await prisma.drive.updateMany({ where: { jobId: id }, data: { status: "REJECTED" } });
    await requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha] });
    expect(await prisma.drive.count({ where: { jobId: id } })).toBe(2);
  });

  it("turns racing duplicate requests into one drive", async () => {
    const id = await newJob("asha");
    const input = { jobId: id, collegeIds: [collegeOf.asha] };
    const results = await Promise.allSettled([1, 2, 3].map(() => requestDrives(prisma, actor.asha.RECRUITER, input)));
    expect(await prisma.drive.count({ where: { jobId: id } })).toBe(1);
    for (const r of results) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(DomainError);
  });

  it("writes nothing when one of several colleges is not the visitor's", async () => {
    const id = await newJob("asha");
    await expectDomainError(
      requestDrives(prisma, actor.asha.RECRUITER, { jobId: id, collegeIds: [collegeOf.asha, collegeOf.bala] }),
      /your demo/,
    );
    expect(await prisma.drive.count({ where: { jobId: id } })).toBe(0);
  });

  it("refuses requesting another visitor's job", async () => {
    const balaJob = await newJob("bala");
    await expectDomainError(
      requestDrives(prisma, actor.asha.RECRUITER, { jobId: balaJob, collegeIds: [collegeOf.asha] }),
      /not in your demo/,
    );
  });
});

describe("the real job actions", () => {
  const jobFields = {
    title: "Action Test Role",
    description: "Created through the real server action.",
    location: "Pune",
    minPackage: "500000",
    maxPackage: "800000",
    minCgpa: "",
    branches: ["CSE"],
  };

  it.each(["STUDENT", "OFFICER"] as const)("refuses every job action for a %s and changes nothing", async (role) => {
    const target = await newJob("asha", { title: "Untouched" });
    current.actor = actor.asha[role];
    const before = { jobs: await prisma.job.count(), drives: await prisma.drive.count() };
    expect(await actions.createJobAction(IDLE, form(jobFields))).toEqual(REFUSED);
    expect(await actions.updateJobAction(IDLE, form({ ...jobFields, jobId: target }))).toEqual(REFUSED);
    expect(await actions.deleteJobAction(IDLE, form({ jobId: target, confirm: "on" }))).toEqual(REFUSED);
    expect(await actions.requestDriveAction(IDLE, form({ jobId: target, collegeIds: [collegeOf.asha] }))).toEqual(
      REFUSED,
    );
    expect({ jobs: await prisma.job.count(), drives: await prisma.drive.count() }).toEqual(before);
    expect((await prisma.job.findUniqueOrThrow({ where: { id: target } })).title).toBe("Untouched");
  });

  it("lets the recruiter create, update, request and delete through the actions", async () => {
    current.actor = actor.asha.RECRUITER;
    current.leaveMessage.mockClear();
    await expect(actions.createJobAction(IDLE, form(jobFields))).rejects.toThrow(/NEXT_REDIRECT/);
    expect(current.leaveMessage.mock.calls).toEqual([["posted"]]);
    const created = (await listCompanyJobs(prisma, actor.asha.RECRUITER)).find((j) => j.title === "Action Test Role");
    expect(created).toBeTruthy();

    const updated = await actions.updateJobAction(
      IDLE,
      form({ ...jobFields, jobId: created!.id, title: "Renamed Role" }),
    );
    expect(updated.status).toBe("ok");
    const requested = await actions.requestDriveAction(
      IDLE,
      form({ jobId: created!.id, collegeIds: [collegeOf.asha] }),
    );
    expect(requested.status).toBe("ok");
    const refusedDelete = await actions.deleteJobAction(IDLE, form({ jobId: created!.id, confirm: "on" }));
    expect(refusedDelete).toMatchObject({ status: "error", message: expect.stringMatching(/drive/) });

    const spare = await newJob("asha", { title: "Spare" });
    const unconfirmed = await actions.deleteJobAction(IDLE, form({ jobId: spare }));
    expect(unconfirmed).toMatchObject({ status: "error", fieldErrors: { confirm: [expect.any(String)] } });
    expect(await prisma.job.count({ where: { id: spare } })).toBe(1);
    // A refusal leaves no message behind.
    expect(current.leaveMessage).toHaveBeenCalledTimes(1);
    await expect(actions.deleteJobAction(IDLE, form({ jobId: spare, confirm: "on" }))).rejects.toThrow(/NEXT_REDIRECT/);
    expect(await prisma.job.count({ where: { id: spare } })).toBe(0);
    expect(current.leaveMessage).toHaveBeenLastCalledWith("deleted");
  });

  it("returns field errors for bad input without writing anything", async () => {
    current.actor = actor.asha.RECRUITER;
    const before = await prisma.job.count();
    const result = await actions.createJobAction(IDLE, form({ ...jobFields, maxPackage: "100" }));
    expect(result.status === "error" && result.fieldErrors?.maxPackage?.length).toBeGreaterThan(0);
    expect(await prisma.job.count()).toBe(before);
  });
});
