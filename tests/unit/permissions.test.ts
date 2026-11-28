// The permission table: which role may run which server action. This test is the written-down
// copy of the matrix; a change to src/lib/auth/permissions.ts must be made here too.
import { describe, expect, it } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { ACTION_NAMES, can, type ActionName } from "@/lib/auth/permissions";

const ROLES: Role[] = ["STUDENT", "RECRUITER", "OFFICER"];
const S = "STUDENT";
const R = "RECRUITER";
const O = "OFFICER";

const EXPECTED: Record<ActionName, Role[]> = {
  "profile.updateName": [S, R, O],
  "college.update": [O],
  "company.update": [R],
  "job.create": [R],
  "job.update": [R],
  "job.delete": [R],
  "drive.request": [R],
  "application.changeStage": [R],
  "offer.make": [R],
  "studentDetail.update": [S],
  "application.apply": [S],
  "application.withdraw": [S],
  "offer.respond": [S],
  "drive.approve": [O],
  "drive.reject": [O],
  "drive.setDate": [O],
  "drive.close": [O],
  "report.export": [O],
  "usage.view": [O],
};

describe("permission matrix", () => {
  it("lists exactly the actions written down here", () => {
    expect([...ACTION_NAMES].sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  const cases = ACTION_NAMES.flatMap((action) => ROLES.map((role) => [action, role] as const));
  it.each(cases)("%s as %s", (action, role) => {
    expect(can(role, action)).toBe(EXPECTED[action].includes(role));
  });

  it("refuses unknown roles and actions", () => {
    expect(can("ADMIN" as Role, "college.update")).toBe(false);
    expect(can(O, "college.delete" as ActionName)).toBe(false);
  });
});
