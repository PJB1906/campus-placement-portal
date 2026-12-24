// Input rules for stage changes and offers (PR 3.2). The joining date must fall within the next 12
// months (owner decision, Phase 3); "today" is the date in India.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addYear, OfferInput, StageChange, todayInIndia } from "@/lib/validation";

const UUID = "3f2b9c3e-1a2b-4c5d-8e9f-0a1b2c3d4e5f";

describe("todayInIndia and addYear", () => {
  it("uses the date in India, which can be a day ahead of UTC", () => {
    expect(todayInIndia(new Date("2026-11-27T20:00:00Z"))).toBe("2026-11-28");
    expect(todayInIndia(new Date("2026-11-27T10:00:00Z"))).toBe("2026-11-27");
  });

  it("adds one year, rolling 29 February over to 1 March", () => {
    expect(addYear("2026-11-27")).toBe("2027-11-27");
    expect(addYear("2028-02-29")).toBe("2029-03-01");
  });
});

describe("StageChange", () => {
  it.each(["SHORTLISTED", "INTERVIEWED"])("accepts a move to %s", (to) => {
    expect(StageChange.parse({ applicationId: UUID, to })).toEqual({ applicationId: UUID, to });
  });

  it("accepts a rejection only if it is confirmed", () => {
    expect(StageChange.safeParse({ applicationId: UUID, to: "REJECTED", confirm: "on" }).success).toBe(true);
    const result = StageChange.safeParse({ applicationId: UUID, to: "REJECTED" });
    expect(result.error?.issues.find((i) => i.path[0] === "confirm")?.message).toBe(
      "Please confirm that you want to reject this applicant.",
    );
  });

  it.each(["OFFERED", "ACCEPTED", "DECLINED", "WITHDRAWN", "APPLIED", "nonsense"])(
    "refuses %s, which a recruiter can't choose here",
    (to) => {
      expect(StageChange.safeParse({ applicationId: UUID, to }).success).toBe(false);
    },
  );

  it("needs the application id as a UUID", () => {
    expect(StageChange.safeParse({ applicationId: "1", to: "SHORTLISTED" }).success).toBe(false);
  });
});

describe("OfferInput", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T06:00:00Z")); // 27 November 2026 in India
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const GOOD = { applicationId: UUID, offerPackage: "750000", joiningDate: "2027-07-01" };

  it("parses a good offer, turning the package into a number", () => {
    expect(OfferInput.parse(GOOD)).toEqual({ applicationId: UUID, offerPackage: 750000, joiningDate: "2027-07-01" });
  });

  it("allows today and exactly one year from today", () => {
    expect(OfferInput.safeParse({ ...GOOD, joiningDate: "2026-11-27" }).success).toBe(true);
    expect(OfferInput.safeParse({ ...GOOD, joiningDate: "2027-11-27" }).success).toBe(true);
  });

  it("judges today by India's date, not UTC's", () => {
    vi.setSystemTime(new Date("2026-11-27T20:00:00Z")); // already 28 November in India
    const result = OfferInput.safeParse({ ...GOOD, joiningDate: "2026-11-27" });
    expect(result.error?.issues.find((i) => i.path[0] === "joiningDate")?.message).toBe("Choose a date from today on.");
    expect(OfferInput.safeParse({ ...GOOD, joiningDate: "2027-11-28" }).success).toBe(true);
  });

  it.each([
    ["a past date", "2026-11-26", "Choose a date from today on."],
    ["a date more than 12 months away", "2027-11-28", "Choose a date within the next 12 months."],
    ["a date that does not exist", "2027-02-30", "Enter a date."],
    ["an empty date", "", "Enter a date."],
    ["a date in another format", "01/07/2027", "Enter a date."],
  ])("refuses %s", (_label, joiningDate, message) => {
    const result = OfferInput.safeParse({ ...GOOD, joiningDate });
    expect(result.error?.issues.find((i) => i.path[0] === "joiningDate")?.message).toBe(message);
  });

  it.each([
    ["an empty package", "", "Enter an amount in rupees."],
    ["a zero package", "0", "Enter an amount above zero."],
    ["a fractional package", "750000.5", "Use whole rupees."],
  ])("refuses %s", (_label, offerPackage, message) => {
    const result = OfferInput.safeParse({ ...GOOD, offerPackage });
    expect(result.error?.issues.find((i) => i.path[0] === "offerPackage")?.message).toBe(message);
  });
});
