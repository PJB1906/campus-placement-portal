/** Display helpers shared by pages. */
import type { DriveStatus } from "@/generated/prisma/enums";
import { BRANCH_LABEL, type Branch } from "@/lib/branches";

const INR = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function formatInr(amount: number): string {
  return INR.format(amount);
}

export function formatPackageRange(min: number, max: number): string {
  return min === max ? `${formatInr(min)} a year` : `${formatInr(min)} to ${formatInr(max)} a year`;
}

export function formatBranches(codes: string[]): string {
  if (codes.length === 0) return "All branches";
  return codes.map((c) => BRANCH_LABEL[c as Branch] ?? c).join(", ");
}

export const DRIVE_STATUS_LABEL: Record<DriveStatus, string> = {
  REQUESTED: "Requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CLOSED: "Closed",
};
