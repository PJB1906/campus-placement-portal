/**
 * A student's profile and the drives they can apply to (PR 4.1, D18). Every query is limited to the
 * student's own profile, college and demo world (D16). Profile changes, applying and accepting an
 * offer each lock the student's profile row first, so they can't race each other.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { DomainError, type ActionState, type Actor } from "@/lib/auth/action-core";
import { ELIGIBILITY_REASONS, eligibilityReasons, type EligibilityReason } from "@/lib/eligibility";
import { dateOnly, gradYearRange } from "@/lib/validation";
import { audit } from "./world";

type Tx = Prisma.TransactionClient;

export type StudentDetailValues = { branch: string; gradYear: number; cgpa: number; skills: string[] };

export type StudentDriveView = {
  driveId: string;
  title: string;
  companyName: string;
  description: string;
  location: string;
  minPackage: number;
  maxPackage: number;
  minCgpa: number;
  branches: string[];
  /** YYYY-MM-DD once the officer sets it (Phase 5). */
  driveDate: string | null;
};

export type StudentDrives = {
  profileComplete: boolean;
  /** Has accepted an offer: may not apply any more (D18). */
  placed: boolean;
  eligible: StudentDriveView[];
  /** Approved drives at the student's college that they don't qualify for, and why. */
  ineligible: { count: number; reasons: EligibilityReason[] };
  /** Drives at the student's college that the officer hasn't answered yet, whatever the filters. */
  waiting: number;
};

export type DriveFilterValues = { title?: string; location?: string; minPackage?: number };

/** The student's own profile in their own world. */
function ownStudent(actor: Actor): Prisma.ProfileWhereInput {
  return { id: actor.profileId, authUserId: actor.authUserId, role: "STUDENT" };
}

const NOT_IN_DEMO = "Your student role is not in your demo.";

/** Whether the student has accepted an offer: they may not apply any more (D18). */
export async function isPlaced(db: PrismaClient | Tx, studentId: string): Promise<boolean> {
  return (await db.offer.count({ where: { status: "ACCEPTED", application: { studentId } } })) > 0;
}

/**
 * Locks the student's own profile row for this transaction. Profile changes, applying (PR 4.2) and
 * accepting an offer (PR 4.3) take it first (D18).
 */
export async function lockOwnStudent(tx: Tx, actor: Actor): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    select id from profile
    where id = ${actor.profileId}::uuid and auth_user_id = ${actor.authUserId}::uuid and role = 'STUDENT'
    for update`;
  if (rows.length !== 1) throw new DomainError(NOT_IN_DEMO);
}

function toValues(d: {
  branch: string;
  gradYear: number;
  cgpa: Prisma.Decimal;
  skills: string[];
}): StudentDetailValues {
  return { branch: d.branch, gradYear: d.gradYear, cgpa: d.cgpa.toNumber(), skills: d.skills };
}

/** The profile values (null until saved) and whether branch and CGPA are locked by an application. */
export async function getStudentProfile(
  db: PrismaClient,
  actor: Actor,
): Promise<{ detail: StudentDetailValues | null; locked: boolean }> {
  const profile = await db.profile.findFirst({
    where: ownStudent(actor),
    select: {
      studentDetail: { select: { branch: true, gradYear: true, cgpa: true, skills: true } },
      _count: { select: { applications: true } },
    },
  });
  if (!profile) throw new DomainError(NOT_IN_DEMO);
  return {
    detail: profile.studentDetail ? toValues(profile.studentDetail) : null,
    locked: profile._count.applications > 0,
  };
}

export async function saveStudentDetail(
  db: PrismaClient,
  actor: Actor,
  input: StudentDetailValues,
): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    await lockOwnStudent(tx, actor);
    const existing = await tx.studentDetail.findUnique({ where: { profileId: actor.profileId } });
    const before = existing ? toValues(existing) : null;
    const changed = {
      branch: before?.branch !== input.branch,
      gradYear: before?.gradYear !== input.gradYear,
      cgpa: before?.cgpa !== input.cgpa,
      skills: before?.skills.join("\n") !== input.skills.join("\n"),
    };
    // A new or changed year must be in today's range; an unchanged saved one is kept (D18).
    const { from, to } = gradYearRange();
    if (changed.gradYear && (input.gradYear < from || input.gradYear > to)) {
      throw new DomainError(`Choose a graduation year from ${from} to ${to}.`);
    }
    // Once the student has applied, recruiters have seen these values (D18).
    const applied = (await tx.application.count({ where: { studentId: actor.profileId } })) > 0;
    if (applied && before && (changed.branch || changed.cgpa)) {
      throw new DomainError("Your branch and CGPA are locked because you have applied to a drive.");
    }
    const values = { branch: input.branch, gradYear: input.gradYear, cgpa: input.cgpa, skills: input.skills };
    await tx.studentDetail.upsert({
      where: { profileId: actor.profileId },
      create: { profileId: actor.profileId, ...values },
      update: values,
    });
    const fields = Object.entries(changed)
      .filter(([, yes]) => yes)
      .map(([field]) => field);
    // Field names only: the values are personal. A save that changes nothing isn't audited.
    if (fields.length > 0) {
      await audit(tx, actor.profileId, "studentDetail.update", "student_detail", actor.profileId, { fields });
    }
  });
  return { status: "ok", message: "Profile saved." };
}

const insensitive = (value: string | undefined) =>
  value ? { contains: value, mode: "insensitive" as const } : undefined;

/**
 * Approved drives at the student's own college that they haven't applied to (withdrawn ones
 * included: they can't apply again), split by eligibility, after the filters. Drives that still wait
 * for approval are only counted.
 */
export async function listStudentDrives(
  db: PrismaClient,
  actor: Actor,
  filters: DriveFilterValues,
): Promise<StudentDrives> {
  const profile = await db.profile.findFirst({
    where: ownStudent(actor),
    select: { collegeId: true, studentDetail: { select: { branch: true, cgpa: true } } },
  });
  if (!profile) throw new DomainError(NOT_IN_DEMO);
  const detail = profile.studentDetail
    ? { branch: profile.studentDetail.branch, cgpa: profile.studentDetail.cgpa.toNumber() }
    : null;
  const placed = await isPlaced(db, actor.profileId);
  const ownCollege = { kind: "DEMO", ownerAuthUserId: actor.authUserId } as const;
  const ownCompany = { ownerAuthUserId: actor.authUserId };

  const drives = profile.collegeId
    ? await db.drive.findMany({
        where: {
          status: "APPROVED",
          collegeId: profile.collegeId,
          applications: { none: { studentId: actor.profileId } },
          college: ownCollege,
          job: {
            company: ownCompany,
            title: insensitive(filters.title),
            location: insensitive(filters.location),
            // The job can pay at least the amount asked for.
            maxPackage: filters.minPackage === undefined ? undefined : { gte: filters.minPackage },
          },
        },
        select: {
          id: true,
          status: true,
          collegeId: true,
          driveDate: true,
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
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      })
    : [];

  const eligible: StudentDriveView[] = [];
  const reasons = new Set<EligibilityReason>();
  let ineligibleCount = 0;
  for (const d of drives) {
    const why = eligibilityReasons({
      drive: { status: d.status, collegeId: d.collegeId },
      job: { minCgpa: d.job.minCgpa.toNumber(), allowedBranches: d.job.allowedBranches },
      student: { collegeId: profile.collegeId, detail, placed },
    });
    if (why.length > 0) {
      ineligibleCount++;
      why.forEach((r) => reasons.add(r));
      continue;
    }
    eligible.push({
      driveId: d.id,
      title: d.job.title,
      companyName: d.job.company.name,
      description: d.job.description,
      location: d.job.location,
      minPackage: d.job.minPackage.toNumber(),
      maxPackage: d.job.maxPackage.toNumber(),
      minCgpa: d.job.minCgpa.toNumber(),
      branches: d.job.allowedBranches,
      driveDate: d.driveDate ? dateOnly(d.driveDate) : null,
    });
  }
  // Without a profile, or once placed, the page says so instead of counting drives.
  const counted = detail !== null && !placed;
  const waiting =
    counted && profile.collegeId
      ? await db.drive.count({
          where: {
            status: "REQUESTED",
            collegeId: profile.collegeId,
            college: ownCollege,
            job: { company: ownCompany },
          },
        })
      : 0;
  return {
    profileComplete: detail !== null,
    placed,
    eligible,
    ineligible: counted
      ? { count: ineligibleCount, reasons: ELIGIBILITY_REASONS.filter((r) => reasons.has(r)) }
      : { count: 0, reasons: [] },
    waiting,
  };
}
