// Input rules for the student profile and the drive filters (PR 4.1, D18).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DriveFilters, gradYearRange, StudentDetailInput } from "@/lib/validation";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-27T06:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const GOOD = { branch: "CSE", gradYear: "2027", cgpa: "8.25", skills: "Python, SQL ,  machine learning" };

describe("gradYearRange", () => {
  it("runs from last year to four years ahead, by India's calendar", () => {
    expect(gradYearRange()).toEqual({ from: 2025, to: 2030 });
    // 31 December 20:00 UTC is already 1 January in India.
    expect(gradYearRange(new Date("2026-12-31T20:00:00Z"))).toEqual({ from: 2026, to: 2031 });
  });
});

describe("StudentDetailInput", () => {
  it("parses a good profile, splitting the skills", () => {
    expect(StudentDetailInput.parse(GOOD)).toEqual({
      branch: "CSE",
      gradYear: 2027,
      cgpa: 8.25,
      skills: ["Python", "SQL", "machine learning"],
    });
  });

  it("leaves the year's range to the server, which keeps an unchanged saved year (D18)", () => {
    expect(StudentDetailInput.parse({ ...GOOD, gradYear: "2019" }).gradYear).toBe(2019);
  });

  it("counts skills after dropping repeats", () => {
    const eleven = "Go, go, a1, b2, c3, d4, e5, f6, g7, h8, i9";
    expect(StudentDetailInput.parse({ ...GOOD, skills: eleven }).skills).toHaveLength(10);
  });

  it("allows no skills, and drops empty and repeated ones (ignoring case)", () => {
    expect(StudentDetailInput.parse({ ...GOOD, skills: "" }).skills).toEqual([]);
    expect(StudentDetailInput.parse({ ...GOOD, skills: "C++, , c++, C#, .NET" }).skills).toEqual(["C++", "C#", ".NET"]);
  });

  it.each([
    ["an unknown branch", { branch: "ASTROLOGY" }, "branch", "Choose your branch."],
    ["no branch", { branch: "" }, "branch", "Choose your branch."],
    ["a year that is not a number", { gradYear: "next" }, "gradYear", "Choose a graduation year."],
    ["no year", { gradYear: "" }, "gradYear", "Choose a graduation year."],
    ["a year that isn't four digits", { gradYear: "27" }, "gradYear", "Choose a graduation year."],
    ["an empty CGPA", { cgpa: "" }, "cgpa", "Enter your CGPA."],
    ["a CGPA above 10", { cgpa: "10.01" }, "cgpa", "Use 0 to 10."],
    ["a CGPA with three decimals", { cgpa: "8.255" }, "cgpa", "Use at most two decimals."],
    ["more than 10 skills", { skills: "a1,b2,c3,d4,e5,f6,g7,h8,i9,j10,k11" }, "skills", "List at most 10 skills."],
    ["no skills field at all", { skills: undefined }, "skills", "List your skills, or leave the box empty."],
    ["a one-letter skill", { skills: "R" }, "skills", "Use at least 2 characters."],
    ["a skill with markup", { skills: "<b>SQL</b>" }, "skills", undefined],
  ])("refuses %s", (_label, change, field, message) => {
    const result = StudentDetailInput.safeParse({ ...GOOD, ...change });
    const issue = result.error?.issues.find((i) => i.path[0] === field);
    expect(issue).toBeTruthy();
    if (message) expect(issue?.message).toBe(message);
  });
});

describe("DriveFilters", () => {
  it("treats empty or missing filters as no filter", () => {
    expect(DriveFilters.parse({})).toEqual({});
    expect(DriveFilters.parse({ title: "", location: " ", minPackage: "" })).toEqual({});
  });

  it("parses filters from the address bar", () => {
    expect(DriveFilters.parse({ title: " Engineer ", location: "Pune", minPackage: "600000" })).toEqual({
      title: "Engineer",
      location: "Pune",
      minPackage: 600000,
    });
  });

  it("uses the first value when a filter is repeated", () => {
    expect(DriveFilters.parse({ title: ["Engineer", "Analyst"] })).toEqual({ title: "Engineer" });
  });

  it.each([
    ["markup in the title", { title: "<script>" }],
    ["a package that is not a number", { minPackage: "lots" }],
    ["a title that is too long", { title: "x".repeat(61) }],
  ])("refuses %s", (_label, raw) => {
    expect(DriveFilters.safeParse(raw).success).toBe(false);
  });
});
