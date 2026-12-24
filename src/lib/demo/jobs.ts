/**
 * Jobs and drive requests for a recruiter (PR 3.1). Every query is limited to the recruiter's own
 * company in their own demo world (D16); drives can only be requested at the visitor's own demo
 * colleges. Writes on one job are serialised with a row lock, so racing requests can't create
 * duplicate drives or delete a job that just got one.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { DriveStatus } from "@/generated/prisma/enums";
import { DomainError, type ActionState, type Actor } from "@/lib/auth/action-core";
import { dateOnly } from "@/lib/validation";
import { audit } from "./world";

type Tx = Prisma.TransactionClient;

export type JobFieldsInput = {
  title: string;
  description: string;
  location: string;
  minPackage: number;
  maxPackage: number;
  minCgpa: number;
  branches: string[];
};

export type JobView = {
  id: string;
  title: string;
  description: string;
  location: string;
  minPackage: number;
  maxPackage: number;
  minCgpa: number;
  branches: string[];
  /** Package, CGPA and branches are fixed once a drive is approved (owner decision, Phase 3). */
  locked: boolean;
  drives: {
    id: string;
    collegeId: string;
    collegeName: string;
    collegeCity: string;
    status: DriveStatus;
    /** YYYY-MM-DD once the officer sets it. */
    driveDate: string | null;
  }[];
};

/** Drives in these states block a second request for the same job and college. */
const OPEN_DRIVE: DriveStatus[] = ["REQUESTED", "APPROVED"];
/** A drive that was ever approved (and may have applicants) fixes the job's rules (D17). */
export const LOCKING_DRIVE: DriveStatus[] = ["APPROVED", "CLOSED"];

const JOB_SELECT = {
  id: true,
  title: true,
  description: true,
  location: true,
  minPackage: true,
  maxPackage: true,
  minCgpa: true,
  allowedBranches: true,
  drives: {
    select: {
      id: true,
      collegeId: true,
      status: true,
      driveDate: true,
      college: { select: { name: true, city: true } },
    },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.JobSelect;

type JobRow = Prisma.JobGetPayload<{ select: typeof JOB_SELECT }>;

function toView(job: JobRow): JobView {
  return {
    id: job.id,
    title: job.title,
    description: job.description,
    location: job.location,
    minPackage: job.minPackage.toNumber(),
    maxPackage: job.maxPackage.toNumber(),
    minCgpa: job.minCgpa.toNumber(),
    branches: job.allowedBranches,
    locked: job.drives.some((d) => LOCKING_DRIVE.includes(d.status)),
    drives: job.drives.map((d) => ({
      id: d.id,
      collegeId: d.collegeId,
      collegeName: d.college.name,
      collegeCity: d.college.city,
      status: d.status,
      driveDate: d.driveDate ? dateOnly(d.driveDate) : null,
    })),
  };
}

function requireCompany(actor: Actor): string {
  if (!actor.companyId) throw new DomainError("Your recruiter role has no company.");
  return actor.companyId;
}

/** Jobs of the recruiter's own company in their own world. */
export function ownJobs(actor: Actor): Prisma.JobWhereInput {
  return { companyId: requireCompany(actor), company: { ownerAuthUserId: actor.authUserId } };
}

export async function listCompanyJobs(db: PrismaClient, actor: Actor): Promise<JobView[]> {
  const jobs = await db.job.findMany({ where: ownJobs(actor), select: JOB_SELECT, orderBy: { createdAt: "desc" } });
  return jobs.map(toView);
}

export async function getCompanyJob(db: PrismaClient, actor: Actor, jobId: string): Promise<JobView | null> {
  const job = await db.job.findFirst({ where: { id: jobId, ...ownJobs(actor) }, select: JOB_SELECT });
  return job ? toView(job) : null;
}

/**
 * Locks the job row for this transaction, but only if it is the recruiter's own (so nobody can
 * hold a lock on another visitor's job), then loads it. Every writer of a job's drives must take
 * this lock first, including the officer's drive approval in Phase 5 (D17).
 */
async function lockOwnJob(tx: Tx, actor: Actor, jobId: string): Promise<JobRow> {
  const companyId = requireCompany(actor);
  const locked = await tx.$queryRaw<{ id: string }[]>`
    select j.id from job j join company c on c.id = j.company_id
    where j.id = ${jobId}::uuid and j.company_id = ${companyId}::uuid
      and c.owner_auth_user_id = ${actor.authUserId}::uuid
    for update of j`;
  if (locked.length !== 1) throw new DomainError("That job is not in your demo.");
  const job = await tx.job.findFirst({ where: { id: jobId, ...ownJobs(actor) }, select: JOB_SELECT });
  if (!job) throw new DomainError("That job is not in your demo.");
  return job;
}

export async function createJob(db: PrismaClient, actor: Actor, input: JobFieldsInput): Promise<string> {
  const companyId = requireCompany(actor);
  return db.$transaction(async (tx) => {
    const company = await tx.company.count({ where: { id: companyId, ownerAuthUserId: actor.authUserId } });
    if (company !== 1) throw new DomainError("Your company is not in your demo.");
    const job = await tx.job.create({
      data: {
        companyId,
        createdBy: actor.profileId,
        title: input.title,
        description: input.description,
        location: input.location,
        minPackage: input.minPackage,
        maxPackage: input.maxPackage,
        minCgpa: input.minCgpa,
        allowedBranches: input.branches,
      },
      select: { id: true },
    });
    await audit(tx, actor.profileId, "job.create", "job", job.id, { fields: Object.keys(input) });
    return job.id;
  });
}

const sameBranches = (a: string[], b: string[]) => [...a].sort().join(",") === [...b].sort().join(",");

export async function updateJob(
  db: PrismaClient,
  actor: Actor,
  input: JobFieldsInput & { jobId: string },
): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    const job = await lockOwnJob(tx, actor, input.jobId);
    const changed = {
      title: job.title !== input.title,
      description: job.description !== input.description,
      location: job.location !== input.location,
      minPackage: job.minPackage.toNumber() !== input.minPackage,
      maxPackage: job.maxPackage.toNumber() !== input.maxPackage,
      minCgpa: job.minCgpa.toNumber() !== input.minCgpa,
      branches: !sameBranches(job.allowedBranches, input.branches),
    };
    const lockedChange = changed.minPackage || changed.maxPackage || changed.minCgpa || changed.branches;
    if (toView(job).locked && lockedChange) {
      throw new DomainError("Package, CGPA and branches are locked because a drive for this job is approved.");
    }
    await tx.job.update({
      where: { id: job.id },
      data: {
        title: input.title,
        description: input.description,
        location: input.location,
        minPackage: input.minPackage,
        maxPackage: input.maxPackage,
        minCgpa: input.minCgpa,
        allowedBranches: input.branches,
      },
    });
    const fields = Object.entries(changed)
      .filter(([, yes]) => yes)
      .map(([field]) => field);
    await audit(tx, actor.profileId, "job.update", "job", job.id, { fields });
  });
  return { status: "ok", message: "Job saved." };
}

export async function deleteJob(db: PrismaClient, actor: Actor, input: { jobId: string }): Promise<void> {
  await db.$transaction(async (tx) => {
    const job = await lockOwnJob(tx, actor, input.jobId);
    if (job.drives.length > 0) throw new DomainError("A job with drive requests can't be deleted.");
    await tx.job.delete({ where: { id: job.id } });
    await audit(tx, actor.profileId, "job.delete", "job", job.id, {});
  });
}

export async function requestDrives(
  db: PrismaClient,
  actor: Actor,
  input: { jobId: string; collegeIds: string[] },
): Promise<ActionState> {
  const count = await db.$transaction(async (tx) => {
    const job = await lockOwnJob(tx, actor, input.jobId);
    // Only the visitor's own demo colleges: never a real college, never another visitor's.
    const colleges = await tx.college.findMany({
      where: { id: { in: input.collegeIds }, kind: "DEMO", ownerAuthUserId: actor.authUserId },
      select: { id: true, name: true },
    });
    if (colleges.length !== input.collegeIds.length) {
      throw new DomainError("Choose colleges from your demo.");
    }
    const open = await tx.drive.findFirst({
      where: { jobId: job.id, collegeId: { in: input.collegeIds }, status: { in: OPEN_DRIVE } },
      select: { college: { select: { name: true } } },
    });
    if (open) throw new DomainError(`This job already has an open drive request at ${open.college.name}.`);

    for (const college of colleges) {
      const drive = await tx.drive.create({
        data: { jobId: job.id, collegeId: college.id, status: "REQUESTED" },
        select: { id: true },
      });
      await audit(tx, actor.profileId, "drive.request", "drive", drive.id, { jobId: job.id });
    }
    return colleges.length;
  });
  return { status: "ok", message: count === 1 ? "Drive requested." : `${count} drives requested.` };
}
