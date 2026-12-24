// The officer's list of applications: its order and page as the address names them, the addresses its links lead to, and
// the numbers under it. The database's side is in tests/integration/officer-applications.test.ts.
import { describe, expect, it } from "vitest";
import { applicationsHref, nextSort, pageNumbers } from "@/lib/application-list";
import { ApplicationListInput, APPLICATION_SORTS } from "@/lib/validation";

describe("the order and the page in the address", () => {
  it("are the newest first and page 1 unless the address says otherwise", () => {
    expect(ApplicationListInput.parse({})).toEqual({ sort: "-applied", page: 1 });
    expect(ApplicationListInput.parse({ sort: "", page: "" })).toEqual({ sort: "-applied", page: 1 });
    expect(ApplicationListInput.parse({ sort: "student", page: "3" })).toEqual({ sort: "student", page: 3 });
  });

  it.each([{ sort: "fullName" }, { sort: "--applied" }, { page: "0" }, { page: "-1" }, { page: "1.5" }, { page: "x" }])(
    "fall back quietly from %o, so an old or mistyped link still shows the list",
    (raw) => {
      expect(ApplicationListInput.parse(raw)).toEqual({ sort: "-applied", page: 1 });
    },
  );

  it("take the first of several values", () => {
    expect(ApplicationListInput.parse({ sort: ["job", "cgpa"], page: ["2", "9"] })).toEqual({ sort: "job", page: 2 });
  });

  it("still refuse a filter that can't be used", () => {
    expect(ApplicationListInput.safeParse({ status: "HIRED" }).success).toBe(false);
  });
});

describe("a column's link", () => {
  it.each([
    ["applied", "-student", "-applied"],
    ["applied", "-applied", "applied"],
    ["applied", "applied", "-applied"],
    ["cgpa", "-applied", "-cgpa"],
    ["cgpa", "-cgpa", "cgpa"],
    ["student", "-applied", "student"],
    ["student", "student", "-student"],
    ["job", "-job", "job"],
    ["status", "-applied", "status"],
  ] as const)("on %s, with the list by %s, sorts by %s", (column, now, next) => {
    expect(nextSort(column, now)).toBe(next);
    expect(APPLICATION_SORTS).toContain(next);
  });
});

describe("the address of a list", () => {
  it("names only what differs from the list as it opens", () => {
    expect(applicationsHref({})).toBe("/officer/applications");
    expect(applicationsHref({ sort: "-applied", page: 1 })).toBe("/officer/applications");
    expect(applicationsHref({ status: "OFFERED", company: "Example & Labs", sort: "student", page: 2 })).toBe(
      "/officer/applications?status=OFFERED&company=Example+%26+Labs&sort=student&page=2",
    );
  });
});

describe("the page numbers under a list", () => {
  it.each([
    [1, 2, "1 2"],
    [3, 7, "1 2 3 4 5 6 7"],
    [1, 12, "1 2 … 12"],
    [4, 12, "1 2 3 4 5 … 12"],
    [6, 12, "1 … 5 6 7 … 12"],
    [12, 12, "1 … 11 12"],
  ])("on page %i of %i are %s", (page, pages, shown) => {
    expect(
      pageNumbers(page, pages)
        .map((n) => n ?? "…")
        .join(" "),
    ).toBe(shown);
  });
});
