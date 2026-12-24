/**
 * The officer's view of every application at their college (PR 5.2). Read only: officers make no
 * moves on applications. Limited to the officer's own demo college and jobs in their own world (D16).
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ApplicationStatus, OfferStatus } from "@/generated/prisma/enums";
import type { StatusCounts } from "@/lib/application-state";
import type { Actor } from "@/lib/auth/action-core";
import { dateInIndia, type ApplicationFilterValues } from "@/lib/validation";

/** The most rows the page shows; the count says how many match in all. */
export const APPLICATIONS_SHOWN = 200;

export type CollegeApplicationView = {
  id: string;
  studentName: string;
  /** Null if the student has no profile details (they can't apply without, but kept safe). */
  branch: string | null;
  cgpa: number | null;
  title: string;
  companyName: string;
  status: ApplicationStatus;
  /** YYYY-MM-DD in India's calendar. */
  appliedOn: string;
  offer: { offerPackage: number; status: OfferStatus } | null;
};

const insensitive = (value: string | undefined) =>
  value ? { contains: value, mode: "insensitive" as const } : undefined;

/** Applications to drives at the officer's own demo college, of jobs in the same world. */
function collegeApplications(actor: Actor): Prisma.ApplicationWhereInput | null {
  if (actor.role !== "OFFICER" || !actor.collegeId) return null;
  return {
    drive: {
      collegeId: actor.collegeId,
      college: { kind: "DEMO", ownerAuthUserId: actor.authUserId },
      job: { company: { ownerAuthUserId: actor.authUserId } },
    },
  };
}

/** How many applications the officer's college has in each status. Empty for any other role. */
export async function countCollegeApplications(db: PrismaClient, actor: Actor): Promise<StatusCounts> {
  const where = collegeApplications(actor);
  if (!where) return {};
  const groups = await db.application.groupBy({ by: ["status"], where, _count: true });
  return Object.fromEntries(groups.map((g) => [g.status, g._count]));
}

export async function listCollegeApplications(
  db: PrismaClient,
  actor: Actor,
  filters: ApplicationFilterValues,
  limit = APPLICATIONS_SHOWN,
): Promise<{ rows: CollegeApplicationView[]; total: number }> {
  const own = collegeApplications(actor);
  if (!own) return { rows: [], total: 0 };
  const where: Prisma.ApplicationWhereInput = {
    AND: [
      own,
      {
        status: filters.status,
        student: filters.branch ? { studentDetail: { branch: filters.branch } } : undefined,
        drive: {
          job: { title: insensitive(filters.title), company: { name: insensitive(filters.company) } },
        },
      },
    ],
  };
  const [rows, total] = await Promise.all([
    db.application.findMany({
      where,
      select: {
        id: true,
        status: true,
        appliedAt: true,
        student: { select: { fullName: true, studentDetail: { select: { branch: true, cgpa: true } } } },
        drive: { select: { job: { select: { title: true, company: { select: { name: true } } } } } },
        offer: { select: { package: true, status: true } },
      },
      orderBy: [{ appliedAt: "desc" }, { id: "asc" }],
      take: limit,
    }),
    db.application.count({ where }),
  ]);
  return {
    total,
    rows: rows.map((a) => ({
      id: a.id,
      studentName: a.student.fullName,
      branch: a.student.studentDetail?.branch ?? null,
      cgpa: a.student.studentDetail?.cgpa.toNumber() ?? null,
      title: a.drive.job.title,
      companyName: a.drive.job.company.name,
      status: a.status,
      appliedOn: dateInIndia(a.appliedAt),
      offer: a.offer ? { offerPackage: a.offer.package.toNumber(), status: a.offer.status } : null,
    })),
  };
}
