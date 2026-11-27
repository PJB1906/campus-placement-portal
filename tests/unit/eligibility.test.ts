// The eligibility rules (Phase 4, D18): who may apply to a drive. Pure function, no database.
import { describe, expect, it } from "vitest";
import { eligibilityReasons, type EligibilityInput } from "@/lib/eligibility";

const COLLEGE = "3f2b9c3e-1a2b-4c5d-8e9f-0a1b2c3d4e5f";
const OTHER = "9a8b7c6d-1a2b-4c5d-8e9f-0a1b2c3d4e5f";

const OK: EligibilityInput = {
  drive: { status: "APPROVED", collegeId: COLLEGE },
  job: { minCgpa: 7, allowedBranches: ["CSE", "IT"] },
  student: { collegeId: COLLEGE, detail: { branch: "CSE", cgpa: 8 }, placed: false },
};

function withChange(change: {
  drive?: Partial<EligibilityInput["drive"]>;
  job?: Partial<EligibilityInput["job"]>;
  student?: Partial<EligibilityInput["student"]>;
}): EligibilityInput {
  return {
    drive: { ...OK.drive, ...change.drive },
    job: { ...OK.job, ...change.job },
    student: { ...OK.student, ...change.student },
  };
}

describe("eligibilityReasons", () => {
  it("finds nothing wrong for a matching student", () => {
    expect(eligibilityReasons(OK)).toEqual([]);
  });

  it("accepts a CGPA exactly at the minimum, also for values floating point can't hold exactly", () => {
    expect(eligibilityReasons(withChange({ student: { detail: { branch: "CSE", cgpa: 7 } } }))).toEqual([]);
    // 0.7 + 0.1 is 0.7999999999999999 in floating point, just below 0.8; CGPAs are compared in hundredths.
    expect(
      eligibilityReasons(
        withChange({ job: { minCgpa: 0.8 }, student: { detail: { branch: "CSE", cgpa: 0.7 + 0.1 } } }),
      ),
    ).toEqual([]);
  });

  it("treats a job with no branches as open to every branch", () => {
    expect(
      eligibilityReasons(withChange({ job: { allowedBranches: [] }, student: { detail: { branch: "MBA", cgpa: 8 } } })),
    ).toEqual([]);
  });

  it.each([
    ["a drive that is only requested", { drive: { status: "REQUESTED" as const } }, "DRIVE_NOT_APPROVED"],
    ["a rejected drive", { drive: { status: "REJECTED" as const } }, "DRIVE_NOT_APPROVED"],
    ["a closed drive", { drive: { status: "CLOSED" as const } }, "DRIVE_NOT_APPROVED"],
    ["a drive at another college", { drive: { collegeId: OTHER } }, "OTHER_COLLEGE"],
    ["a student without a college", { student: { collegeId: null } }, "OTHER_COLLEGE"],
    ["a student without a profile", { student: { detail: null } }, "NO_PROFILE"],
    ["a CGPA just below the minimum", { student: { detail: { branch: "CSE", cgpa: 6.99 } } }, "CGPA_TOO_LOW"],
    ["a branch the job doesn't take", { student: { detail: { branch: "MECH", cgpa: 8 } } }, "BRANCH_NOT_ALLOWED"],
    ["a student who has accepted an offer", { student: { placed: true } }, "ALREADY_PLACED"],
  ])("refuses %s", (_label, change, reason) => {
    expect(eligibilityReasons(withChange(change))).toEqual([reason]);
  });

  it("lists every reason at once", () => {
    expect(
      eligibilityReasons(
        withChange({ drive: { status: "REQUESTED" }, student: { detail: { branch: "MECH", cgpa: 5 }, placed: true } }),
      ),
    ).toEqual(["DRIVE_NOT_APPROVED", "CGPA_TOO_LOW", "BRANCH_NOT_ALLOWED", "ALREADY_PLACED"]);
  });

  it("does not judge CGPA or branch without a profile", () => {
    expect(eligibilityReasons(withChange({ student: { detail: null } }))).toEqual(["NO_PROFILE"]);
  });
});
