/**
 * The officer's view of every application at their college (PR 5.2). Read only: officers make no
 * moves on applications. Limited to the officer's own demo college and jobs in their own world (D16).
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ApplicationStatus, OfferStatus } from "@/generated/prisma/enums";
import type { StatusCounts } from "@/lib/application-state";
import type { Actor } from "@/lib/auth/action-core";
import type { SortColumn } from "@/lib/application-list";
import { dateInIndia, type ApplicationFilterValues, type ApplicationSort } from "@/lib/validation";

export const APPLICATIONS_A_PAGE = 20;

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

const ORDER: Record<SortColumn, (order: Prisma.SortOrder) => Prisma.ApplicationOrderByWithRelationInput> = {
  applied: (order) => ({ appliedAt: order }),
  student: (order) => ({ student: { fullName: order } }),
  job: (order) => ({ drive: { job: { title: order } } }),
  cgpa: (order) => ({ student: { studentDetail: { cgpa: order } } }),
  // The database knows the statuses in the order of the stages.
  status: (order) => ({ status: order }),
};

/** One page of the list, and how many applications and pages there are. A page after the last one is the last one. */
export async function listCollegeApplications(
  db: PrismaClient,
  actor: Actor,
  filters: ApplicationFilterValues,
  {
    sort = "-applied",
    page = 1,
    size = APPLICATIONS_A_PAGE,
  }: { sort?: ApplicationSort; page?: number; size?: number } = {},
): Promise<{ rows: CollegeApplicationView[]; total: number; page: number; pages: number }> {
  const own = collegeApplications(actor);
  if (!own) return { rows: [], total: 0, page: 1, pages: 1 };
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
  const total = await db.application.count({ where });
  const pages = Math.max(1, Math.ceil(total / size));
  const shown = Math.min(page, pages);
  const column = sort.replace("-", "") as SortColumn;
  const rows = await db.application.findMany({
    where,
    select: {
      id: true,
      status: true,
      appliedAt: true,
      student: { select: { fullName: true, studentDetail: { select: { branch: true, cgpa: true } } } },
      drive: { select: { job: { select: { title: true, company: { select: { name: true } } } } } },
      offer: { select: { package: true, status: true } },
    },
    // The newest first among equals, and the id last, so that no application changes its page between two clicks.
    orderBy: [ORDER[column](sort.startsWith("-") ? "desc" : "asc"), { appliedAt: "desc" }, { id: "asc" }],
    skip: (shown - 1) * size,
    take: size,
  });
  return {
    total,
    page: shown,
    pages,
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
