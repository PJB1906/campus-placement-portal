// Input rules for the onboarding and settings forms.
import { describe, expect, it } from "vitest";
import { CityInput, CollegeNameInput, CompanyNameInput, DisplayNameInput, IndustryInput } from "@/lib/validation";

describe("DisplayNameInput", () => {
  it("accepts ordinary names, trimmed, including non-English letters", () => {
    expect(DisplayNameInput.parse("  Test Officer ")).toBe("Test Officer");
    expect(DisplayNameInput.parse("O'Neil-Rao")).toBe("O'Neil-Rao");
    expect(DisplayNameInput.parse("परीक्षा नाम")).toBe("परीक्षा नाम");
  });

  it.each(["", " ", "A", "x".repeat(61), "<script>", "name@example.test", "a\u0000b", "https://x.test"])(
    "rejects %j",
    (value) => {
      expect(DisplayNameInput.safeParse(value).success).toBe(false);
    },
  );
});

describe("college and company names", () => {
  it("allow the punctuation real names use", () => {
    expect(CollegeNameInput.parse("St. Mary's College of Engineering (Autonomous)")).toBeTruthy();
    expect(CompanyNameInput.parse("Acme & Sons Pvt. Ltd.")).toBeTruthy();
  });

  it.each(["AB", "x".repeat(101), "<b>College</b>", "College\nName"])("reject %j", (value) => {
    expect(CollegeNameInput.safeParse(value).success).toBe(false);
    expect(CompanyNameInput.safeParse(value).success).toBe(false);
  });
});

describe("CityInput and IndustryInput", () => {
  it("accept plain words", () => {
    expect(CityInput.parse("Navi Mumbai")).toBe("Navi Mumbai");
    expect(IndustryInput.parse("IT services")).toBe("IT services");
  });

  it("treat an empty industry as not given", () => {
    expect(IndustryInput.parse("")).toBeUndefined();
    expect(IndustryInput.parse("   ")).toBeUndefined();
    expect(IndustryInput.parse(undefined)).toBeUndefined();
  });

  it("reject markup and over-long values", () => {
    expect(CityInput.safeParse("<i>Pune</i>").success).toBe(false);
    expect(CityInput.safeParse("P").success).toBe(false);
    expect(IndustryInput.safeParse("x".repeat(61)).success).toBe(false);
  });
});
