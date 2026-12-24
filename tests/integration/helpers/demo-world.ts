// Demo worlds for the student tests: a visitor holding all three roles, and drives of their company's
// jobs at their college. Drive approval is the officer's step (Phase 5), so it is written directly.
// All names are synthetic.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import type { DriveStatus } from "@/generated/prisma/enums";
import type { Actor } from "@/lib/auth/action-core";
import { createJob, requestDrives } from "@/lib/demo/jobs";
import { createOfficer, createRecruiter, createStudent, listWorldColleges, loadActor } from "@/lib/demo/world";

export type Visitor = { STUDENT: Actor; RECRUITER: Actor; OFFICER: Actor; collegeId: string };

export const JOB = {
  title: "Graduate Engineer",
  description: "Build and test backend services.",
  location: "Pune",
  minPackage: 600000,
  maxPackage: 900000,
  minCgpa: 7,
  branches: ["CSE", "IT"],
};

/** A new visitor with all three roles in their own demo world. */
export async function visitor(prisma: PrismaClient): Promise<Visitor> {
  const authUserId = randomUUID();
  await createOfficer(prisma, authUserId, { fullName: "Test Officer", collegeName: "Sunrise College", city: "Pune" });
  await createRecruiter(prisma, authUserId, { fullName: "Test Recruiter", companyName: "Example Labs" });
  const [college] = await listWorldColleges(prisma, authUserId);
  await createStudent(prisma, authUserId, { fullName: "Test Student", collegeId: college!.id });
  return {
    STUDENT: (await loadActor(prisma, authUserId, "STUDENT"))!,
    RECRUITER: (await loadActor(prisma, authUserId, "RECRUITER"))!,
    OFFICER: (await loadActor(prisma, authUserId, "OFFICER"))!,
    collegeId: college!.id,
  };
}

/** A job of the visitor's company with one drive at their college, in the given state; returns the drive id. */
export async function drive(
  prisma: PrismaClient,
  v: Visitor,
  job: Partial<typeof JOB> = {},
  status: DriveStatus = "APPROVED",
): Promise<string> {
  const jobId = await createJob(prisma, v.RECRUITER, { ...JOB, ...job });
  await requestDrives(prisma, v.RECRUITER, { jobId, collegeIds: [v.collegeId] });
  const { id } = await prisma.drive.findFirstOrThrow({ where: { jobId } });
  if (status !== "REQUESTED") await prisma.drive.update({ where: { id }, data: { status } }); // Phase 5's step
  return id;
}

/**
 * Requested drives that must never count for `v`, which the app itself can't create: one of their job at a second
 * college of theirs, and one of another visitor's job at their college.
 */
export async function strayRequests(prisma: PrismaClient, v: Visitor): Promise<void> {
  const second = await prisma.college.create({
    data: { name: "Second College", city: "Pune", kind: "DEMO", ownerAuthUserId: v.OFFICER.authUserId },
  });
  const own = await createJob(prisma, v.RECRUITER, JOB);
  const foreign = await createJob(prisma, (await visitor(prisma)).RECRUITER, JOB);
  await prisma.drive.createMany({
    data: [
      { jobId: own, collegeId: second.id },
      { jobId: foreign, collegeId: v.collegeId },
    ],
  });
}
