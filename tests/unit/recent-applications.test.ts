// The list of the newest applications on an overview (src/components/recent-applications.tsx). All names are synthetic.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecentApplications } from "@/components/recent-applications";

const row = (n: number, studentName?: string) => ({
  id: `id-${n}`,
  title: `Role ${n}`,
  companyName: "Example Labs",
  studentName,
  appliedOn: "2026-12-24",
  status: "APPLIED" as const,
});
const html = (rows: ReturnType<typeof row>[]) =>
  renderToStaticMarkup(createElement(RecentApplications, { rows, allHref: "/all", whenEmpty: "Soon." }));

describe("the newest applications on an overview", () => {
  it("are the first five of those the page has, in their order", () => {
    const shown = html([1, 2, 3, 4, 5, 6, 7].map((n) => row(n))).match(/Role \d/g);
    expect(shown).toEqual(["Role 1", "Role 2", "Role 3", "Role 4", "Role 5"]);
  });

  it("say what is missing while there are none", () => {
    expect(html([])).toContain("No applications yet. Soon.");
    expect(html([])).not.toContain("<table");
  });

  it("name the student only where the page gives one", () => {
    expect(html([row(1, "Test Student")])).toContain("Student</th>");
    expect(html([row(1, "Test Student")])).toContain("Test Student");
    expect(html([row(1)])).not.toContain("Student</th>");
  });
});
