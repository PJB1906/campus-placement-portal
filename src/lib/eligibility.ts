/**
 * Who may apply to a drive (D18). The one place these rules live: the drives list uses it, and the
 * apply action checks it again inside its transaction. Pure, so the rules are unit-tested alone.
 */
import type { DriveStatus } from "@/generated/prisma/enums";

/** Every reason, in the order they are reported. */
export const ELIGIBILITY_REASONS = [
  "DRIVE_NOT_APPROVED",
  "OTHER_COLLEGE",
  "NO_PROFILE",
  "CGPA_TOO_LOW",
  "BRANCH_NOT_ALLOWED",
  "ALREADY_PLACED",
] as const;

export type EligibilityReason = (typeof ELIGIBILITY_REASONS)[number];

export type EligibilityInput = {
  drive: { status: DriveStatus; collegeId: string };
  /** No branches means every branch is allowed. */
  job: { minCgpa: number; allowedBranches: string[] };
  /** `detail` is null until the student completes their profile; `placed` means an accepted offer. */
  student: { collegeId: string | null; detail: { branch: string; cgpa: number } | null; placed: boolean };
};

/** CGPAs have two decimals; comparing whole hundredths avoids floating-point surprises. */
const hundredths = (cgpa: number) => Math.round(cgpa * 100);

/** Every reason the student may not apply, in a fixed order; empty means eligible. */
export function eligibilityReasons({ drive, job, student }: EligibilityInput): EligibilityReason[] {
  const reasons: EligibilityReason[] = [];
  if (drive.status !== "APPROVED") reasons.push("DRIVE_NOT_APPROVED");
  if (student.collegeId === null || student.collegeId !== drive.collegeId) reasons.push("OTHER_COLLEGE");
  if (student.detail === null) {
    reasons.push("NO_PROFILE");
  } else {
    if (hundredths(student.detail.cgpa) < hundredths(job.minCgpa)) reasons.push("CGPA_TOO_LOW");
    if (job.allowedBranches.length > 0 && !job.allowedBranches.includes(student.detail.branch)) {
      reasons.push("BRANCH_NOT_ALLOWED");
    }
  }
  if (student.placed) reasons.push("ALREADY_PLACED");
  return reasons;
}
