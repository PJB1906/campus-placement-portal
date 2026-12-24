/**
 * The officer's drive requests (PR 5.1, D17, D20): approving, rejecting, closing and dating drives
 * at the officer's own college. Every query is limited to that college in the officer's own demo
 * world (D16).
 *
 * Every change here first locks the drive's job row (`for update`), the same lock the recruiter's
 * job edits and drive requests take (D17), and applying takes in share mode (D18). So an approval
 * can't race an edit of the job's rules, and a close can't slip in under an apply's eligibility
 * check. This code takes no other lock, so it can't deadlock with applying, which takes the
 * student's profile first and then the job.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { DriveStatus } from "@/generated/prisma/enums";
import { DomainError, type ActionState, type Actor } from "@/lib/auth/action-core";
import { DRIVE_STATUS_LABEL } from "@/lib/format";
import { dateInIndia, dateOnly } from "@/lib/validation";
import { audit } from "./world";

type Tx = Prisma.TransactionClient;

const NOT_HERE = "That drive is not at your college.";

export type CollegeDriveView = {
  id: string;
  title: string;
  companyName: string;
  description: string;
  location: string;
  minPackage: number;
  maxPackage: number;
  minCgpa: number;
  branches: string[];
  status: DriveStatus;
  /** YYYY-MM-DD, or null until the officer sets one. */
  driveDate: string | null;
  applicants: number;
  /** YYYY-MM-DD in India's calendar. */
  requestedOn: string;
};

/** Drives at the officer's own demo college, of jobs in the same world. */
function collegeDrives(actor: Actor): Prisma.DriveWhereInput | null {
  if (actor.role !== "OFFICER" || !actor.collegeId) return null;
  return {
    collegeId: actor.collegeId,
    college: { kind: "DEMO", ownerAuthUserId: actor.authUserId },
    job: { company: { ownerAuthUserId: actor.authUserId } },
  };
}

/**
 * Locks the drive's job row for this transaction, but only for a drive at the officer's own college
 * in their own world, checked against the officer's profile in the database (so nobody can hold a
 * lock on another visitor's job). Returns the drive as it is under the lock.
 */
async function lockCollegeDrive(tx: Tx, actor: Actor, driveId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    select j.id from drive d
      join job j on j.id = d.job_id
      join company co on co.id = j.company_id
      join college c on c.id = d.college_id
      join profile p on p.college_id = d.college_id
    where d.id = ${driveId}::uuid
      and p.id = ${actor.profileId}::uuid and p.auth_user_id = ${actor.authUserId}::uuid and p.role = 'OFFICER'
      and c.kind = 'DEMO' and c.owner_auth_user_id = ${actor.authUserId}::uuid
      and co.owner_auth_user_id = ${actor.authUserId}::uuid
    for update of j`;
  if (rows.length !== 1) throw new DomainError(NOT_HERE);
  // Read only now, under the lock, so the status can't change before this transaction writes.
  return tx.drive.findUniqueOrThrow({ where: { id: driveId }, select: { id: true, jobId: true, status: true } });
}

const label = (status: DriveStatus) => DRIVE_STATUS_LABEL[status].toLowerCase();

/** Moves the drive from `from` to `to` under the job lock; refuses any other starting status. */
async function moveDrive(
  db: PrismaClient,
  actor: Actor,
  driveId: string,
  move: { from: DriveStatus; to: DriveStatus; refusal: string; action: string },
): Promise<void> {
  await db.$transaction(async (tx) => {
    const drive = await lockCollegeDrive(tx, actor, driveId);
    if (drive.status !== move.from) throw new DomainError(`${move.refusal} This one is ${label(drive.status)}.`);
    await tx.drive.update({
      where: { id: drive.id },
      data: { status: move.to, ...(move.to === "APPROVED" ? { approvedBy: actor.profileId } : {}) },
    });
    await audit(tx, actor.profileId, move.action, "drive", drive.id, { jobId: drive.jobId });
  });
}

/** Approving fixes the job's package range, minimum CGPA and branches for good (D17). */
export async function approveDrive(db: PrismaClient, actor: Actor, input: { driveId: string }): Promise<ActionState> {
  await moveDrive(db, actor, input.driveId, {
    from: "REQUESTED",
    to: "APPROVED",
    refusal: "Only a requested drive can be approved.",
    action: "drive.approve",
  });
  return { status: "ok", message: "Drive approved." };
}

/** Only a requested drive: an approved one may have applicants, whose fate would need deciding (D17). */
export async function rejectDrive(db: PrismaClient, actor: Actor, input: { driveId: string }): Promise<ActionState> {
  await moveDrive(db, actor, input.driveId, {
    from: "REQUESTED",
    to: "REJECTED",
    refusal: "Only a requested drive can be rejected.",
    action: "drive.reject",
  });
  return { status: "ok", message: "Drive request rejected." };
}

/** No new applications; the drive's applicants carry on, as stage changes and offers allow (D17). */
export async function closeDrive(db: PrismaClient, actor: Actor, input: { driveId: string }): Promise<ActionState> {
  await moveDrive(db, actor, input.driveId, {
    from: "APPROVED",
    to: "CLOSED",
    refusal: "Only an approved drive can be closed.",
    action: "drive.close",
  });
  return { status: "ok", message: "Drive closed." };
}

/** Sets or clears the date of a requested or approved drive. The input rules check the window. */
export async function setDriveDate(
  db: PrismaClient,
  actor: Actor,
  input: { driveId: string; driveDate: string | null },
): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    const drive = await lockCollegeDrive(tx, actor, input.driveId);
    if (drive.status !== "REQUESTED" && drive.status !== "APPROVED") {
      throw new DomainError(`Only a requested or approved drive can have a date. This one is ${label(drive.status)}.`);
    }
    await tx.drive.update({
      where: { id: drive.id },
      data: { driveDate: input.driveDate ? new Date(`${input.driveDate}T00:00:00Z`) : null },
    });
    await audit(tx, actor.profileId, "drive.setDate", "drive", drive.id, {
      jobId: drive.jobId,
      cleared: input.driveDate === null,
    });
  });
  return { status: "ok", message: input.driveDate ? "Drive date saved." : "Drive date cleared." };
}

/** How many drives the officer's college has in each status. All zero for any other role. */
export async function countCollegeDrives(db: PrismaClient, actor: Actor): Promise<Record<DriveStatus, number>> {
  const counts = { REQUESTED: 0, APPROVED: 0, REJECTED: 0, CLOSED: 0 };
  const where = collegeDrives(actor);
  if (!where) return counts;
  const groups = await db.drive.groupBy({ by: ["status"], where, _count: true });
  for (const { status, _count } of groups) counts[status] = _count;
  return counts;
}

/** How many approved drives at the officer's college nobody has applied to. Zero for any other role. */
export async function countDrivesWithoutApplicants(db: PrismaClient, actor: Actor): Promise<number> {
  const where = collegeDrives(actor);
  return where ? db.drive.count({ where: { ...where, status: "APPROVED", applications: { none: {} } } }) : 0;
}

/** The drives at the officer's college, newest first. Empty for any other role. */
export async function listCollegeDrives(db: PrismaClient, actor: Actor): Promise<CollegeDriveView[]> {
  const where = collegeDrives(actor);
  if (!where) return [];
  const rows = await db.drive.findMany({
    where,
    select: {
      id: true,
      status: true,
      driveDate: true,
      createdAt: true,
      job: {
        select: {
          title: true,
          description: true,
          location: true,
          minPackage: true,
          maxPackage: true,
          minCgpa: true,
          allowedBranches: true,
          company: { select: { name: true } },
        },
      },
      _count: { select: { applications: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });
  return rows.map((d) => ({
    id: d.id,
    title: d.job.title,
    companyName: d.job.company.name,
    description: d.job.description,
    location: d.job.location,
    minPackage: d.job.minPackage.toNumber(),
    maxPackage: d.job.maxPackage.toNumber(),
    minCgpa: d.job.minCgpa.toNumber(),
    branches: d.job.allowedBranches,
    status: d.status,
    driveDate: d.driveDate ? dateOnly(d.driveDate) : null,
    applicants: d._count.applications,
    requestedOn: dateInIndia(d.createdAt),
  }));
}
