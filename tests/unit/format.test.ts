// The display helpers that have rules of their own (src/lib/format.ts). All names are synthetic.
import { describe, expect, it } from "vitest";
import { formatNeeds, initials } from "@/lib/format";

describe("the initials beside a visitor's name", () => {
  it("are the first letters of the first and the last word", () => {
    expect(initials("Test Officer")).toBe("TO");
    expect(initials("test placement officer")).toBe("TO");
  });

  it("are one letter for a name of one word, however long", () => {
    expect(initials("Officer")).toBe("O");
    expect(initials(`Person${"x".repeat(54)}`)).toBe("P");
  });

  it("ignore spaces around and between the words", () => {
    expect(initials("  Test   Officer ")).toBe("TO");
  });

  it("keep a letter whole that takes more than one unit of text", () => {
    // Letters outside the basic range are two units long; half of one would show as a broken sign.
    expect(initials("𝒯est 𝒪fficer")).toBe("𝒯𝒪");
    expect(initials("परीक्षण छात्र")).toBe("पछ");
  });
});

describe("what a drive needs", () => {
  it("is one of the reasons for several drives, and all of them for a single one", () => {
    const reasons = ["CGPA_TOO_LOW", "BRANCH_NOT_ALLOWED"] as const;
    expect(formatNeeds({ count: 3, reasons: [...reasons] })).toBe("a higher CGPA or another branch");
    expect(formatNeeds({ count: 1, reasons: [...reasons] })).toBe("a higher CGPA and another branch");
    expect(formatNeeds({ count: 1, reasons: ["BRANCH_NOT_ALLOWED"] })).toBe("another branch");
  });
});
