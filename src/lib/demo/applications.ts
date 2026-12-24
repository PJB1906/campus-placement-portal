/**
 * Applicants, stage changes and offers (PR 3.2). A recruiter sees and moves only applications to
 * drives of their own company's jobs in their own demo world (D16).
 *
 * Applications are created only by `createApplication` (the row and its APPLIED event), and every
 * status change, here and in the student flows (Phase 4), goes through `transitionApplication`: the
 * state machine decides, and the new status and its ApplicationEvent are written in the caller's
 * transaction. The update only applies if the status is still the one
 * that was read, so racing changes end in exactly one move.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ApplicationStatus, OfferStatus, Role } from "@/generated/prisma/enums";
import { assertTransition, allowedNextStatuses, InvalidTransitionError, isTerminal } from "@/lib/application-state";
import { DomainError, type ActionState, type Actor } from "@/lib/auth/action-core";
import { APPLICATION_STATUS_LABEL, formatInr } from "@/lib/format";
import { dateOnly } from "@/lib/validation";
import { LOCKING_DRIVE, ownJobs } from "./jobs";
import { audit, isUniqueViolation } from "./world";

type Tx = Prisma.TransactionClient;

export type ApplicantView = {
  id: string;
  studentName: string;
  collegeName: string;
  /** Null until the student fills in their profile (Phase 4). Locked since they applied (D18). */
  branch: string | null;
  cgpa: number | null;
  /** As they are now. Left out once the application has ended without a hire (D26). */
  gradYear: number | null;
  skills: string[];
  status: ApplicationStatus;
  /** The moves the recruiter may make next, from the state machine. */
  next: ApplicationStatus[];
  offer: { offerPackage: number; joiningDate: string; status: OfferStatus } | null;
};

/** Applications to drives of the recruiter's own company's jobs in their own world. */
function ownApplications(actor: Actor): Prisma.ApplicationWhereInput {
  return { drive: { job: ownJobs(actor) } };
}

/** Null when the job is not the recruiter's own, so another visitor's job looks like no job at all. */
export async function listJobApplicants(
  db: PrismaClient,
  actor: Actor,
  jobId: string,
): Promise<ApplicantView[] | null> {
  const owned = await db.job.count({ where: { id: jobId, ...ownJobs(actor) } });
  if (owned !== 1) return null;
  const rows = await db.application.findMany({
    where: { drive: { jobId, job: ownJobs(actor) } },
    select: {
      id: true,
      status: true,
      student: {
        select: {
          fullName: true,
          studentDetail: { select: { branch: true, cgpa: true, gradYear: true, skills: true } },
        },
      },
      drive: { select: { college: { select: { name: true } } } },
      offer: { select: { package: true, joiningDate: true, status: true } },
    },
    orderBy: [{ appliedAt: "asc" }, { id: "asc" }],
  });
  return rows.map((a) => {
    const profile = a.student.studentDetail;
    // A student may still change their year and skills. A recruiter who is done with them has no need to see that.
    const done = isTerminal(a.status) && a.status !== "ACCEPTED";
    return {
      id: a.id,
      studentName: a.student.fullName,
      collegeName: a.drive.college.name,
      branch: profile?.branch ?? null,
      cgpa: profile?.cgpa.toNumber() ?? null,
      gradYear: done ? null : (profile?.gradYear ?? null),
      skills: done ? [] : (profile?.skills ?? []),
      status: a.status,
      next: allowedNextStatuses(a.status, "RECRUITER"),
      offer: a.offer
        ? {
            offerPackage: a.offer.package.toNumber(),
            joiningDate: dateOnly(a.offer.joiningDate),
            status: a.offer.status,
          }
        : null,
    };
  });
}

/** How many applicants each of the recruiter's drives has in each status. A status with none is left out. */
export async function countApplicants(
  db: PrismaClient,
  actor: Actor,
): Promise<{ driveId: string; status: ApplicationStatus; count: number }[]> {
  const groups = await db.application.groupBy({
    by: ["driveId", "status"],
    where: ownApplications(actor),
    _count: true,
  });
  return groups.map((g) => ({ driveId: g.driveId, status: g.status, count: g._count }));
}

/**
 * The one way an application's status changes. Checks the move with the state machine, updates the
 * status only if it is still `from`, and writes the event, all in the caller's transaction.
 */
export async function transitionApplication(
  tx: Tx,
  move: { applicationId: string; from: ApplicationStatus; to: ApplicationStatus; role: Role; actorId: string },
): Promise<void> {
  try {
    assertTransition(move.from, move.to, move.role);
  } catch (err) {
    if (err instanceof InvalidTransitionError) {
      const [from, to] = [APPLICATION_STATUS_LABEL[move.from], APPLICATION_STATUS_LABEL[move.to]];
      throw new DomainError(`This applicant can't move from ${from} to ${to}.`);
    }
    throw err;
  }
  const updated = await tx.application.updateMany({
    where: { id: move.applicationId, status: move.from },
    data: { status: move.to },
  });
  if (updated.count !== 1) throw new DomainError("This application just changed. Please reload the page.");
  await tx.applicationEvent.create({
    data: { applicationId: move.applicationId, fromStatus: move.from, toStatus: move.to, actorId: move.actorId },
  });
}

/**
 * The one way an application is created: the row, which starts as APPLIED, and its first event (no
 * "from" status), in the caller's transaction. The caller has already checked eligibility under the
 * student's profile lock (D18); the unique key on (drive, student) backs up its duplicate check.
 */
export async function createApplication(tx: Tx, input: { driveId: string; studentId: string }): Promise<string> {
  let app: { id: string };
  try {
    app = await tx.application.create({
      data: { driveId: input.driveId, studentId: input.studentId, status: "APPLIED" },
      select: { id: true },
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("You have already applied to this drive.");
    throw err;
  }
  await tx.applicationEvent.create({
    data: { applicationId: app.id, fromStatus: null, toStatus: "APPLIED", actorId: input.studentId },
  });
  return app.id;
}

async function loadOwnApplication(tx: Tx, actor: Actor, applicationId: string) {
  const app = await tx.application.findFirst({
    where: { id: applicationId, ...ownApplications(actor) },
    select: {
      id: true,
      status: true,
      drive: { select: { status: true, job: { select: { minPackage: true, maxPackage: true } } } },
    },
  });
  if (!app) throw new DomainError("That application is not in your demo.");
  // Only drives that were approved (and may since be closed). The job's rules are locked for exactly
  // these drives (D17), which is what lets an offer trust the job's package range below.
  if (!LOCKING_DRIVE.includes(app.drive.status)) throw new DomainError("This drive is not open for changes.");
  return app;
}

export async function changeStage(
  db: PrismaClient,
  actor: Actor,
  input: { applicationId: string; to: "SHORTLISTED" | "INTERVIEWED" | "REJECTED" },
): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    const app = await loadOwnApplication(tx, actor, input.applicationId);
    await transitionApplication(tx, {
      applicationId: app.id,
      from: app.status,
      to: input.to,
      role: actor.role,
      actorId: actor.profileId,
    });
    await audit(tx, actor.profileId, "application.stage", "application", app.id, { from: app.status, to: input.to });
  });
  return { status: "ok", message: `Moved to ${APPLICATION_STATUS_LABEL[input.to]}.` };
}

/** Moves the application to "offered" and creates its offer, in one transaction (D17). */
export async function makeOffer(
  db: PrismaClient,
  actor: Actor,
  input: { applicationId: string; offerPackage: number; joiningDate: string },
): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    const app = await loadOwnApplication(tx, actor, input.applicationId);
    // The job's range can't change under us: the drive was approved (checked on load), so the job's
    // package range is locked (D17).
    const [min, max] = [app.drive.job.minPackage.toNumber(), app.drive.job.maxPackage.toNumber()];
    if (input.offerPackage < min || input.offerPackage > max) {
      throw new DomainError(
        `The package must be between ${formatInr(min)} and ${formatInr(max)} a year, the job's range.`,
      );
    }
    await transitionApplication(tx, {
      applicationId: app.id,
      from: app.status,
      to: "OFFERED",
      role: actor.role,
      actorId: actor.profileId,
    });
    const offer = await tx.offer.create({
      data: {
        applicationId: app.id,
        package: input.offerPackage,
        joiningDate: new Date(`${input.joiningDate}T00:00:00Z`),
      },
      select: { id: true },
    });
    // No amounts or dates in the audit log: an offer's terms are personal.
    await audit(tx, actor.profileId, "offer.make", "offer", offer.id, { applicationId: app.id });
  });
  return { status: "ok", message: "Offer made." };
}
