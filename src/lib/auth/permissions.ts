/**
 * Which role may run which server action. Every role-gated action is listed here, including the
 * ones later phases will add, and every action checks this table through `executeAction`.
 * tests/unit/permissions.test.ts holds a written-down copy of the matrix.
 */
import type { Role } from "@/generated/prisma/enums";

const PERMISSIONS = {
  // Phase 2
  "profile.updateName": ["STUDENT", "RECRUITER", "OFFICER"],
  "college.update": ["OFFICER"],
  "company.update": ["RECRUITER"],
  // Phase 3: recruiter flows
  "job.create": ["RECRUITER"],
  "job.update": ["RECRUITER"],
  "job.delete": ["RECRUITER"],
  "drive.request": ["RECRUITER"],
  "application.changeStage": ["RECRUITER"],
  "offer.make": ["RECRUITER"],
  // Phase 4: student flows
  "studentDetail.update": ["STUDENT"],
  "application.apply": ["STUDENT"],
  "application.withdraw": ["STUDENT"],
  "offer.respond": ["STUDENT"],
  // Phase 5: officer flows
  "drive.approve": ["OFFICER"],
  "drive.reject": ["OFFICER"],
  "drive.setDate": ["OFFICER"],
  "drive.close": ["OFFICER"],
  // Phase 6: reports
  "report.export": ["OFFICER"],
  // Phase 7: usage dashboard
  "usage.view": ["OFFICER"],
} as const satisfies Record<string, readonly Role[]>;

export type ActionName = keyof typeof PERMISSIONS;
export const ACTION_NAMES = Object.keys(PERMISSIONS) as ActionName[];

export function can(role: Role, action: ActionName): boolean {
  if (!Object.hasOwn(PERMISSIONS, action)) return false;
  return (PERMISSIONS[action] as readonly Role[]).includes(role);
}
