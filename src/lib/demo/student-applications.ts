/**
 * Applying, withdrawing, answering offers (PR 4.3) and the student's own applications (PR 4.2, D18). Every query is limited to
 * the student's own profile and demo world (D16).
 *
 * Applying takes two locks, always in this order: the student's profile row, then the drive's job
 * row in share mode. While both are held, nothing the eligibility check reads can change before the
 * application is written: profile saves and accepting an offer take the profile lock (D18), every
 * writer of a job's drives takes the job lock (D17), and a job's rules are fixed once a drive is
 * approved (D17). Share mode still lets many students apply to the same job at once.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ApplicationStatus, OfferStatus } from "@/generated/prisma/enums";
import { canTransition } from "@/lib/application-state";
import { DomainError, type ActionState, type Actor } from "@/lib/auth/action-core";
import { eligibilityReasons, type EligibilityReason } from "@/lib/eligibility";
import { dateInIndia, dateOnly } from "@/lib/validation";
import { createApplication, transitionApplication } from "./applications";
import { isPlaced, lockOwnStudent } from "./students";
import { audit, isUniqueViolation } from "./world";

type Tx = Prisma.TransactionClient;

export type StudentApplicationView = {
  id: string;
  title: string;
  companyName: string;
  location: string;
  description: string;
  /** Once the officer sets it. Dates are YYYY-MM-DD in India's calendar. */
  driveDate: string | null;
  status: ApplicationStatus;
  appliedOn: string;
  /** Every status the application has had, oldest first. */
  history: { status: ApplicationStatus; on: string }[];
  canWithdraw: boolean;
  /** `canAccept` is false once answered, or once the student has accepted another offer (D18). */
  offer: { offerPackage: number; joiningDate: string; status: OfferStatus; canAccept: boolean } | null;
};

/** What the student is told when the eligibility check refuses them; the first reason is shown. */
const REFUSAL: Record<EligibilityReason, string> = {
  DRIVE_NOT_APPROVED: "This drive is not open for applications.",
  OTHER_COLLEGE: "This drive is for another college.",
  NO_PROFILE: "Complete your profile before applying.",
  CGPA_TOO_LOW: "Your CGPA is below this job's minimum.",
  BRANCH_NOT_ALLOWED: "This job is not open to your branch.",
  ALREADY_PLACED: "You have accepted an offer, so you can't apply to more drives.",
};

/** Why an application can't be withdrawn any more; the state machine allows it only before an offer. */
const CANT_WITHDRAW: Partial<Record<ApplicationStatus, string>> = {
  OFFERED: "You can't withdraw once you have an offer.",
  ACCEPTED: "You can't withdraw once you have answered the offer.",
  DECLINED: "You can't withdraw once you have answered the offer.",
  REJECTED: "You can't withdraw: the recruiter has rejected this application.",
  WITHDRAWN: "You have already withdrawn this application.",
};

/** The student's own applications in their own world. */
function ownApplications(actor: Actor): Prisma.ApplicationWhereInput {
  return { studentId: actor.profileId, student: { authUserId: actor.authUserId, role: "STUDENT" } };
}

/**
 * Locks the drive's job row in share mode, but only for a drive whose college and company are both
 * in the student's own world, so nobody can hold a lock on another visitor's job.
 */
async function lockDriveJob(tx: Tx, actor: Actor, driveId: string): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    select j.id from drive d
      join job j on j.id = d.job_id
      join company co on co.id = j.company_id
      join college c on c.id = d.college_id
    where d.id = ${driveId}::uuid
      and co.owner_auth_user_id = ${actor.authUserId}::uuid
      and c.owner_auth_user_id = ${actor.authUserId}::uuid and c.kind = 'DEMO'
    for share of j`;
  if (rows.length !== 1) throw new DomainError("That drive is not in your demo.");
}

export async function applyToDrive(db: PrismaClient, actor: Actor, input: { driveId: string }): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    await lockOwnStudent(tx, actor);
    await lockDriveJob(tx, actor, input.driveId);

    // One application per student and drive (a unique key); withdrawing doesn't free the drive again.
    const existing = await tx.application.findUnique({
      where: { driveId_studentId: { driveId: input.driveId, studentId: actor.profileId } },
      select: { status: true },
    });
    if (existing?.status === "WITHDRAWN") {
      throw new DomainError("You withdrew from this drive, so you can't apply to it again.");
    }
    if (existing) throw new DomainError("You have already applied to this drive.");

    // Read only now, under both locks, so the check sees what the application will be judged by.
    const drive = await tx.drive.findUnique({
      where: { id: input.driveId },
      select: { status: true, collegeId: true, job: { select: { minCgpa: true, allowedBranches: true } } },
    });
    const student = await tx.profile.findUnique({
      where: { id: actor.profileId },
      select: { collegeId: true, studentDetail: { select: { branch: true, cgpa: true } } },
    });
    if (!drive || !student) throw new DomainError("That drive is not in your demo.");
    const detail = student.studentDetail;
    const [reason] = eligibilityReasons({
      drive: { status: drive.status, collegeId: drive.collegeId },
      job: { minCgpa: drive.job.minCgpa.toNumber(), allowedBranches: drive.job.allowedBranches },
      student: {
        collegeId: student.collegeId,
        detail: detail ? { branch: detail.branch, cgpa: detail.cgpa.toNumber() } : null,
        placed: await isPlaced(tx, actor.profileId),
      },
    });
    if (reason) throw new DomainError(REFUSAL[reason]);

    const id = await createApplication(tx, { driveId: input.driveId, studentId: actor.profileId });
    await audit(tx, actor.profileId, "application.apply", "application", id, { driveId: input.driveId });
  });
  return { status: "ok", message: "Applied." };
}

/** Withdraws the student's own application, from any stage before an offer (the state machine decides). */
export async function withdrawApplication(
  db: PrismaClient,
  actor: Actor,
  input: { applicationId: string },
): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    const app = await tx.application.findFirst({
      where: { id: input.applicationId, ...ownApplications(actor) },
      select: { id: true, status: true },
    });
    if (!app) throw new DomainError("That application is not in your demo.");
    // Checked here too, for a plain message; transitionApplication checks it again.
    if (!canTransition(app.status, "WITHDRAWN", "STUDENT")) {
      throw new DomainError(CANT_WITHDRAW[app.status] ?? "You can't withdraw this application now.");
    }
    await transitionApplication(tx, {
      applicationId: app.id,
      from: app.status,
      to: "WITHDRAWN",
      role: actor.role,
      actorId: actor.profileId,
    });
    await audit(tx, actor.profileId, "application.withdraw", "application", app.id, { from: app.status });
  });
  return { status: "ok", message: "Application withdrawn." };
}

const ALREADY_ANSWERED = "You have already answered this offer.";
const ALREADY_PLACED = "You have already accepted another offer.";

/**
 * Accepts or declines the student's own open offer (PR 4.3, D18, D19): the application moves from
 * OFFERED through the state machine and the offer takes the same answer, in one transaction.
 *
 * It takes the student's profile lock first, the same first lock as applying and profile saves, and
 * no job lock: answering reads nothing about the job. While the lock is held, nothing else can
 * accept an offer for this student, so only one accept gets past the "already placed" check. The
 * unique index from migration 0005 backs that up in the database.
 */
async function answerOffer(
  db: PrismaClient,
  actor: Actor,
  input: { applicationId: string },
  answer: "ACCEPTED" | "DECLINED",
): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockOwnStudent(tx, actor);
    const app = await tx.application.findFirst({
      where: { id: input.applicationId, ...ownApplications(actor) },
      select: { id: true, status: true, offer: { select: { id: true, status: true } } },
    });
    if (!app) throw new DomainError("That application is not in your demo.");
    if (!app.offer) throw new DomainError("This application has no offer.");
    if (app.offer.status !== "OPEN") throw new DomainError(ALREADY_ANSWERED);
    // Checked here too, for a plain message; transitionApplication checks it again.
    if (!canTransition(app.status, answer, "STUDENT")) throw new DomainError("You can't answer this offer now.");
    // Read under the profile lock, so a racing accept has either committed or not started.
    if (answer === "ACCEPTED" && (await isPlaced(tx, actor.profileId))) throw new DomainError(ALREADY_PLACED);

    try {
      await transitionApplication(tx, {
        applicationId: app.id,
        from: app.status,
        to: answer,
        role: actor.role,
        actorId: actor.profileId,
      });
    } catch (err) {
      // Only reachable if something accepted without the lock: the 0005 index refused it.
      if (isUniqueViolation(err)) throw new DomainError(ALREADY_PLACED);
      throw err;
    }
    const updated = await tx.offer.updateMany({
      where: { id: app.offer.id, status: "OPEN" },
      data: { status: answer },
    });
    if (updated.count !== 1) throw new DomainError("This offer just changed. Please reload the page.");
    // No amounts or dates in the audit log: an offer's terms are personal.
    const action = answer === "ACCEPTED" ? "offer.accept" : "offer.decline";
    await audit(tx, actor.profileId, action, "offer", app.offer.id, { applicationId: app.id });
  });
}

export async function acceptOffer(
  db: PrismaClient,
  actor: Actor,
  input: { applicationId: string },
): Promise<ActionState> {
  await answerOffer(db, actor, input, "ACCEPTED");
  return { status: "ok", message: "Offer accepted." };
}

export async function declineOffer(
  db: PrismaClient,
  actor: Actor,
  input: { applicationId: string },
): Promise<ActionState> {
  await answerOffer(db, actor, input, "DECLINED");
  return { status: "ok", message: "Offer declined." };
}

/** The student's own applications, newest first. */
export async function listStudentApplications(db: PrismaClient, actor: Actor): Promise<StudentApplicationView[]> {
  const rows = await db.application.findMany({
    where: ownApplications(actor),
    select: {
      id: true,
      status: true,
      appliedAt: true,
      drive: {
        select: {
          driveDate: true,
          job: { select: { title: true, location: true, description: true, company: { select: { name: true } } } },
        },
      },
      events: { select: { toStatus: true, at: true }, orderBy: { seq: "asc" } },
      offer: { select: { package: true, joiningDate: true, status: true } },
    },
    orderBy: [{ appliedAt: "desc" }, { id: "asc" }],
  });
  // Every application of this student is in `rows`, so this is the same answer as isPlaced.
  const placed = rows.some((a) => a.offer?.status === "ACCEPTED");
  return rows.map((a) => ({
    id: a.id,
    title: a.drive.job.title,
    companyName: a.drive.job.company.name,
    location: a.drive.job.location,
    description: a.drive.job.description,
    driveDate: a.drive.driveDate ? dateOnly(a.drive.driveDate) : null,
    status: a.status,
    appliedOn: dateInIndia(a.appliedAt),
    history: a.events.map((e) => ({ status: e.toStatus, on: dateInIndia(e.at) })),
    canWithdraw: canTransition(a.status, "WITHDRAWN", "STUDENT"),
    offer: a.offer
      ? {
          offerPackage: a.offer.package.toNumber(),
          joiningDate: dateOnly(a.offer.joiningDate),
          status: a.offer.status,
          canAccept: a.offer.status === "OPEN" && !placed && canTransition(a.status, "ACCEPTED", "STUDENT"),
        }
      : null,
  }));
}
