// Input rules for jobs and drive requests (PR 3.1), and the fixed branch list (owner decision, Phase 3).
import { describe, expect, it } from "vitest";
import { BRANCH_LABEL, BRANCHES } from "@/lib/branches";
import { formToObject } from "@/lib/form-data";
import {
  DriveRequest,
  JobDelete,
  JobDescriptionInput,
  JobInput,
  JobTitleInput,
  JobUpdate,
  LocationInput,
} from "@/lib/validation";

const UUID = "3f2b9c3e-1a2b-4c5d-8e9f-0a1b2c3d4e5f";
const GOOD = {
  title: "Graduate Software Engineer (C++/Rust)",
  description: "Build and test backend services.\nWork with a small team.",
  location: "Pune / Remote",
  minPackage: "600000",
  maxPackage: "900000",
  minCgpa: "7.5",
  branches: ["CSE", "IT"],
};

describe("branches", () => {
  it("is a fixed list with a label for each code", () => {
    expect(BRANCHES).toEqual(["CSE", "IT", "ECE", "EEE", "MECH", "CIVIL", "CHEM", "MBA"]);
    for (const b of BRANCHES) expect(BRANCH_LABEL[b]).toBeTruthy();
  });
});

describe("JobInput", () => {
  it("parses a good job, turning form strings into numbers", () => {
    expect(JobInput.parse(GOOD)).toEqual({
      title: "Graduate Software Engineer (C++/Rust)",
      description: "Build and test backend services.\nWork with a small team.",
      location: "Pune / Remote",
      minPackage: 600000,
      maxPackage: 900000,
      minCgpa: 7.5,
      branches: ["CSE", "IT"],
    });
  });

  it("asks for an amount when a package field is left empty", () => {
    const result = JobInput.safeParse({ ...GOOD, maxPackage: "" });
    expect(result.error?.issues.find((i) => i.path[0] === "maxPackage")?.message).toBe("Enter an amount in rupees.");
  });

  it("treats an empty minimum CGPA as no minimum and no branches as every branch", () => {
    const parsed = JobInput.parse({ ...GOOD, minCgpa: "", branches: [] });
    expect(parsed.minCgpa).toBe(0);
    expect(parsed.branches).toEqual([]);
  });

  it("removes duplicate branches", () => {
    expect(JobInput.parse({ ...GOOD, branches: ["IT", "CSE", "IT"] }).branches).toEqual(["IT", "CSE"]);
  });

  it.each([
    ["a maximum below the minimum", { maxPackage: "500000" }, "maxPackage"],
    ["a zero package", { minPackage: "0" }, "minPackage"],
    ["an empty package", { minPackage: "" }, "minPackage"],
    ["a fractional package", { minPackage: "600000.5" }, "minPackage"],
    ["a package that is not a number", { minPackage: "six lakh" }, "minPackage"],
    ["an absurd package", { maxPackage: "1000000000" }, "maxPackage"],
    ["a CGPA above 10", { minCgpa: "10.5" }, "minCgpa"],
    ["a CGPA with three decimals", { minCgpa: "7.555" }, "minCgpa"],
    ["an unknown branch", { branches: ["ASTROLOGY"] }, "branches"],
  ])("rejects %s", (_label, change, field) => {
    const result = JobInput.safeParse({ ...GOOD, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((i) => i.path[0] === field)).toBe(true);
  });
});

describe("job text fields", () => {
  it("allows the symbols job titles use, and rejects markup", () => {
    expect(JobTitleInput.parse("C# / .NET Developer")).toBe("C# / .NET Developer");
    expect(JobTitleInput.safeParse("<b>Engineer</b>").success).toBe(false);
    expect(JobTitleInput.safeParse("QA").success).toBe(false);
  });

  it("allows free text with line breaks in a description, but no control or direction characters", () => {
    expect(JobDescriptionInput.parse("  Line one.\r\nLine two: 50% travel!  ")).toBe(
      "Line one.\nLine two: 50% travel!",
    );
    expect(JobDescriptionInput.safeParse("Too short").success).toBe(false);
    expect(JobDescriptionInput.safeParse("x".repeat(2001)).success).toBe(false);
    expect(JobDescriptionInput.safeParse("Hidden \u0000 null byte here").success).toBe(false);
    expect(JobDescriptionInput.safeParse("Reversed ‮ text goes here").success).toBe(false);
    // Zero-width joiners are part of Indic scripts and stay allowed.
    expect(JobDescriptionInput.safeParse("क्‍ष and other conjuncts here").success).toBe(true);
  });

  it("allows simple locations", () => {
    expect(LocationInput.parse("Bengaluru (hybrid)")).toBe("Bengaluru (hybrid)");
    expect(LocationInput.safeParse("<i>Pune</i>").success).toBe(false);
  });
});

describe("job update, delete and drive request", () => {
  it("needs the job id as a UUID", () => {
    expect(JobUpdate.safeParse({ ...GOOD, jobId: UUID }).success).toBe(true);
    expect(JobUpdate.safeParse({ ...GOOD, jobId: "1" }).success).toBe(false);
    expect(JobUpdate.safeParse({ ...GOOD, jobId: UUID, maxPackage: "1" }).success).toBe(false);
    expect(JobDelete.safeParse({ jobId: UUID, confirm: "on" }).success).toBe(true);
    expect(JobDelete.safeParse({ jobId: "1", confirm: "on" }).success).toBe(false);
  });

  it("deletes a job only with the confirmation ticked", () => {
    expect(JobDelete.safeParse({ jobId: UUID }).error?.issues.map((i) => i.message)).toEqual([
      "Tick the box to confirm you delete this job.",
    ]);
  });

  it("needs at least one college, each a UUID, without duplicates", () => {
    expect(DriveRequest.parse({ jobId: UUID, collegeIds: [UUID, UUID] })).toEqual({ jobId: UUID, collegeIds: [UUID] });
    expect(DriveRequest.safeParse({ jobId: UUID, collegeIds: [] }).success).toBe(false);
    expect(DriveRequest.safeParse({ jobId: UUID, collegeIds: ["x"] }).success).toBe(false);
  });
});

describe("formToObject", () => {
  it("keeps repeated fields as lists and the rest as single values", () => {
    const data = new FormData();
    data.append("title", "Engineer");
    data.append("branches", "CSE");
    data.append("branches", "IT");
    expect(formToObject(data, ["branches", "collegeIds"])).toEqual({
      title: "Engineer",
      branches: ["CSE", "IT"],
      collegeIds: [],
    });
  });
});
