/** Display helpers shared by pages. */
import type { ApplicationStatus, DriveStatus, OfferStatus } from "@/generated/prisma/enums";
import { BRANCH_LABEL, type Branch } from "@/lib/branches";
import type { EligibilityReason } from "@/lib/eligibility";

const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function formatInr(amount: number): string {
  return INR.format(amount);
}

const COUNT = new Intl.NumberFormat("en-IN");

/** A count with its thousands apart, as "14,617". */
export function formatCount(n: number): string {
  return COUNT.format(n);
}

export function formatPackageRange(min: number, max: number): string {
  return min === max ? `${formatInr(min)} a year` : `${formatInr(min)} to ${formatInr(max)} a year`;
}

export function formatBranches(codes: string[]): string {
  if (codes.length === 0) return "All branches";
  return codes.map((c) => BRANCH_LABEL[c as Branch] ?? c).join(", ");
}

/** What an open drive can need that a student's profile doesn't have. The other reasons are not about the profile. */
const NEED: Partial<Record<EligibilityReason, string>> = {
  CGPA_TOO_LOW: "a higher CGPA",
  BRANCH_NOT_ALLOWED: "another branch",
};

/** "a higher CGPA or another branch" for several drives together; a single drive that lacks both needs one and the other. */
export function formatNeeds({ count, reasons }: { count: number; reasons: EligibilityReason[] }): string {
  return reasons.flatMap((r) => NEED[r] ?? []).join(count === 1 ? " and " : " or ");
}

const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A YYYY-MM-DD date as "1 Jul 2027". */
export function formatDate(date: string): string {
  return DATE.format(new Date(`${date}T00:00:00Z`));
}

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  APPLIED: "Applied",
  SHORTLISTED: "Shortlisted",
  INTERVIEWED: "Interviewed",
  OFFERED: "Offered",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
};

/** An offer's status as the recruiter reads it. */
export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  OPEN: "Waiting for the student",
  ACCEPTED: "Accepted by the student",
  DECLINED: "Declined by the student",
};

/** The same statuses in the student's words (PR 4.3). */
export const STUDENT_OFFER_LABEL: Record<OfferStatus, string> = {
  OPEN: "Waiting for your answer",
  ACCEPTED: "You accepted",
  DECLINED: "You declined",
};

export const DRIVE_STATUS_LABEL: Record<DriveStatus, string> = {
  REQUESTED: "Requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CLOSED: "Closed",
};

/** The first letters of a name's first and last word, for the round sign beside it: "MV". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const picked = words.length > 1 ? [words[0]!, words.at(-1)!] : words;
  // Array.from splits a text into whole letters; an index could cut one in half.
  return picked
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();
}
