/**
 * Applicants, stage changes and offers (PR 3.2). A recruiter sees and moves only applications to
 * drives of their own company's jobs in their own demo world (D16).
 *
 * Every status change, here and in the student flows (Phase 4), goes through
 * `transitionApplication`: the state machine decides, and the new status and its ApplicationEvent
 * are written in the caller's transaction. The update only applies if the status is still the one
 * that was read, so racing changes end in exactly one move.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ApplicationStatus, OfferStatus, Role } from "@/generated/prisma/enums";
import { assertTransition, allowedNextStatuses, InvalidTransitionError } from "@/lib/application-state";
import { DomainError, type ActionState, type Actor } from "@/lib/auth/action-core";
import { APPLICATION_STATUS_LABEL, formatInr } from "@/lib/format";
import { audit } from "./world";

type Tx = Prisma.TransactionClient;

export type ApplicantView = {
  id: string;
  studentName: string;
  collegeName: string;
  /** Null until the student fills in their profile (Phase 4). */
  branch: string | null;
  cgpa: number | null;
  status: ApplicationStatus;
  appliedAt: Date;
  /** The moves the recruiter may make next, from the state machine. */
  next: ApplicationStatus[];
  offer: { offerPackage: number; joiningDate: string; status: OfferStatus } | null;
};

/** Jobs of the recruiter's own company in their own world. */
function ownJob(actor: Actor): Prisma.JobWhereInput {
  if (!actor.companyId) throw new DomainError("Your recruiter role has no company.");
  return { companyId: actor.companyId, company: { ownerAuthUserId: actor.authUserId } };
}

/** Applications to drives of those jobs. */
function ownApplications(actor: Actor): Prisma.ApplicationWhereInput {
  return { drive: { job: ownJob(actor) } };
}

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/** Null when the job is not the recruiter's own, so another visitor's job looks like no job at all. */
export async function listJobApplicants(
  db: PrismaClient,
  actor: Actor,
  jobId: string,
): Promise<ApplicantView[] | null> {
  const job = await db.job.count({ where: { id: jobId, ...ownJob(actor) } });
  if (job !== 1) return null;
  const rows = await db.application.findMany({
    where: { drive: { jobId, job: ownJob(actor) } },
    select: {
      id: true,
      status: true,
      appliedAt: true,
      student: { select: { fullName: true, studentDetail: { select: { branch: true, cgpa: true } } } },
      drive: { select: { college: { select: { name: true } } } },
      offer: { select: { package: true, joiningDate: true, status: true } },
    },
    orderBy: [{ appliedAt: "asc" }, { id: "asc" }],
  });
  return rows.map((a) => ({
    id: a.id,
    studentName: a.student.fullName,
    collegeName: a.drive.college.name,
    branch: a.student.studentDetail?.branch ?? null,
    cgpa: a.student.studentDetail?.cgpa.toNumber() ?? null,
    status: a.status,
    appliedAt: a.appliedAt,
    next: allowedNextStatuses(a.status, "RECRUITER"),
    offer: a.offer
      ? { offerPackage: a.offer.package.toNumber(), joiningDate: dateOnly(a.offer.joiningDate), status: a.offer.status }
      : null,
  }));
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

async function loadOwnApplication(tx: Tx, actor: Actor, applicationId: string) {
  const app = await tx.application.findFirst({
    where: { id: applicationId, ...ownApplications(actor) },
    select: { id: true, status: true, drive: { select: { job: { select: { minPackage: true, maxPackage: true } } } } },
  });
  if (!app) throw new DomainError("That application is not in your demo.");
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
    // The job's range can't change under us: it is locked once a drive is approved (D17).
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
