// Input rules for the officer's drive actions (PR 5.1): approve, reject, close and the drive date.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApproveDriveInput, CloseDriveInput, DriveDateInput, RejectDriveInput } from "@/lib/validation";

beforeEach(() => {
  vi.useFakeTimers();
  // 27 November 2026, 06:00 UTC: 11:30 the same day in India.
  vi.setSystemTime(new Date("2026-11-27T06:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const ID = "0b9f6b2e-6a43-4d0e-9a51-6a2d6f1c9e10";

describe("ApproveDriveInput", () => {
  it("takes a drive id and needs no tick: approving is the normal path", () => {
    expect(ApproveDriveInput.parse({ driveId: ID })).toEqual({ driveId: ID });
    expect(ApproveDriveInput.safeParse({ driveId: "1" }).error?.issues[0]?.message).toBe("Unknown drive.");
  });
});

describe.each([
  ["RejectDriveInput", RejectDriveInput, "Tick the box to confirm you reject this drive request."],
  ["CloseDriveInput", CloseDriveInput, "Tick the box to confirm you close this drive."],
] as const)("%s", (_name, schema, untickedMessage) => {
  it("needs the ticked confirmation box, because it can't be undone", () => {
    expect(schema.parse({ driveId: ID, confirm: "on" })).toEqual({ driveId: ID, confirm: "on" });
    expect(schema.safeParse({ driveId: ID }).error?.issues).toEqual([
      expect.objectContaining({ path: ["confirm"], message: untickedMessage }),
    ]);
    expect(schema.safeParse({ driveId: ID, confirm: "yes" }).success).toBe(false);
  });

  it("refuses a drive id that is not a uuid", () => {
    expect(schema.safeParse({ driveId: "1", confirm: "on" }).error?.issues[0]?.message).toBe("Unknown drive.");
  });
});

describe("DriveDateInput", () => {
  const dateError = (driveDate: string) =>
    DriveDateInput.safeParse({ driveId: ID, driveDate }).error?.issues.map((i) => i.message);

  it("takes a date from today, in India, to 12 months ahead", () => {
    expect(DriveDateInput.parse({ driveId: ID, driveDate: "2026-11-27" })).toEqual({
      driveId: ID,
      driveDate: "2026-11-27",
    });
    expect(DriveDateInput.parse({ driveId: ID, driveDate: "2027-11-27" }).driveDate).toBe("2027-11-27");
  });

  it("clears the date when the field is left empty", () => {
    expect(DriveDateInput.parse({ driveId: ID, driveDate: "" })).toEqual({ driveId: ID, driveDate: null });
  });

  it("refuses a past date, one more than 12 months ahead, and one that isn't a real date", () => {
    expect(dateError("2026-11-26")).toEqual(["Choose a date from today on."]);
    expect(dateError("2027-11-28")).toEqual(["Choose a date within the next 12 months."]);
    expect(dateError("2027-02-30")).toEqual(["Enter a date."]);
    expect(dateError("27/11/2026")).toEqual(["Enter a date."]);
  });

  it("refuses a drive id that is not a uuid", () => {
    expect(DriveDateInput.safeParse({ driveId: "1", driveDate: "" }).error?.issues[0]?.message).toBe("Unknown drive.");
  });
});
