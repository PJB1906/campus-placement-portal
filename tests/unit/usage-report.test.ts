// The officer's usage dashboard (PR 7.2, D22): the pure parts. Which days are in the window (India's
// calendar), and how rows are added up into days, roles and routes. All rows are synthetic.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildUsageReport, dayStart, lastDays, TOP_ROUTES, USAGE_WINDOW_DAYS, type UsageRow } from "@/lib/usage-report";

const row = (day: string, role: UsageRow["role"], route: string, events: number): UsageRow => ({
  day,
  role,
  route,
  events,
});

describe("lastDays", () => {
  it("is 30 days, oldest first, ending today in India", () => {
    const days = lastDays(new Date("2026-11-28T10:00:00Z"));
    expect(USAGE_WINDOW_DAYS).toBe(30);
    expect(days).toHaveLength(30);
    expect(days[0]).toBe("2026-10-30");
    expect(days[29]).toBe("2026-11-28");
  });

  it("changes day at midnight in India, which is 18:30 UTC", () => {
    expect(lastDays(new Date("2026-11-28T18:29:59Z")).at(-1)).toBe("2026-11-28");
    expect(lastDays(new Date("2026-11-28T18:30:00Z")).at(-1)).toBe("2026-11-29");
  });

  it("crosses month and year ends and a leap day", () => {
    const days = lastDays(new Date("2028-03-05T06:00:00Z"));
    expect(days).toContain("2028-02-29");
    expect(days[0]).toBe("2028-02-05");
    expect(lastDays(new Date("2027-01-02T06:00:00Z"))[0]).toBe("2026-12-04");
  });

  it("has no repeated day", () => {
    const days = lastDays(new Date("2026-03-29T06:00:00Z"));
    expect(new Set(days).size).toBe(30);
  });
});

describe("dayStart", () => {
  it("is midnight in India, 18:30 UTC the evening before", () => {
    expect(dayStart("2026-11-28").toISOString()).toBe("2026-11-27T18:30:00.000Z");
  });
});

describe("buildUsageReport", () => {
  const days = lastDays(new Date("2026-11-28T10:00:00Z"));

  it("shows every day, newest first, with 0 for a day with no events", () => {
    const report = buildUsageReport([row("2026-11-28", "STUDENT", "/student", 3)], days);
    expect(report.byDay).toHaveLength(30);
    expect(report.byDay[0]).toEqual({ day: "2026-11-28", events: 3 });
    expect(report.byDay[1]).toEqual({ day: "2026-11-27", events: 0 });
    expect(report.byDay.at(-1)).toEqual({ day: "2026-10-30", events: 0 });
  });

  it("adds up rows of the same day, and the total is the sum of the days", () => {
    const report = buildUsageReport(
      [
        row("2026-11-28", "STUDENT", "/student", 3),
        row("2026-11-28", "OFFICER", "/officer", 2),
        row("2026-11-20", null, "/", 5),
      ],
      days,
    );
    expect(report.byDay[0]?.events).toBe(5);
    expect(report.total).toBe(10);
    expect(report.byDay.reduce((sum, d) => sum + d.events, 0)).toBe(report.total);
  });

  it("ignores a row outside the window rather than adding it to a day", () => {
    const report = buildUsageReport(
      [row("2026-10-29", "STUDENT", "/student", 9), row("2026-11-29", "STUDENT", "/student", 9)],
      days,
    );
    expect(report.total).toBe(0);
  });

  it("lists every role in a fixed order, with 0 for one that has no events, and no-role last", () => {
    const report = buildUsageReport(
      [row("2026-11-28", "OFFICER", "/officer", 4), row("2026-11-28", null, "/", 2)],
      days,
    );
    expect(report.byRole).toEqual([
      { role: "STUDENT", events: 0 },
      { role: "RECRUITER", events: 0 },
      { role: "OFFICER", events: 4 },
      { role: null, events: 2 },
    ]);
    expect(report.byRole.reduce((sum, r) => sum + r.events, 0)).toBe(report.total);
  });

  it("ranks routes by events, then by route name, and keeps the top 10", () => {
    expect(TOP_ROUTES).toBe(10);
    const rows = Array.from({ length: 12 }, (_, i) =>
      row("2026-11-28", "STUDENT", `/route-${String(i).padStart(2, "0")}`, 1),
    );
    rows.push(row("2026-11-27", "STUDENT", "/student", 7), row("2026-11-28", "OFFICER", "/student", 1));
    rows.push(row("2026-11-28", "OFFICER", "/officer", 8));
    const { topRoutes } = buildUsageReport(rows, days);
    expect(topRoutes).toHaveLength(10);
    // /student has 7 + 1 and /officer has 8: a tie, so the route name decides.
    expect(topRoutes[0]).toEqual({ route: "/officer", events: 8 });
    expect(topRoutes[1]).toEqual({ route: "/student", events: 8 });
    // The ties at 1 event come in route order, so the list is the same on every visit.
    expect(topRoutes.slice(2).map((r) => r.route)).toEqual(
      Array.from({ length: 8 }, (_, i) => `/route-${String(i).padStart(2, "0")}`),
    );
  });

  it("adds up one route across days and roles before ranking", () => {
    const { topRoutes } = buildUsageReport(
      [
        row("2026-11-28", "STUDENT", "/student", 2),
        row("2026-11-27", "OFFICER", "/student", 2),
        row("2026-11-26", null, "/officer", 3),
      ],
      days,
    );
    expect(topRoutes).toEqual([
      { route: "/student", events: 4 },
      { route: "/officer", events: 3 },
    ]);
  });

  it("has no routes, no events and 30 zero days when there are no rows", () => {
    const report = buildUsageReport([], days);
    expect(report.total).toBe(0);
    expect(report.topRoutes).toEqual([]);
    expect(report.byDay.every((d) => d.events === 0)).toBe(true);
  });
});

describe("usage dashboard query", () => {
  // The code without its comments, so the words in a comment can't fail or pass these checks.
  const code = readFileSync("src/lib/usage-report.ts", "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  const sql = /\$queryRaw<[^>]*>`([\s\S]*?)`/.exec(code)?.[1] ?? "";

  it("is one tagged query on the usage table alone, with no join and no other table", () => {
    expect(sql).not.toBe("");
    expect(sql).not.toMatch(/\bjoin\b|\bunion\b|\bwith\b|\(\s*select\b/i);
    expect([...sql.matchAll(/\bfrom\s+("?\w+"?)/gi)].map((m) => m[1])).toEqual(['"usage_event"']);
  });

  it("never selects the session hash, so it can't reach the page", () => {
    expect(code).not.toMatch(/session_hash|sessionHash/i);
  });

  it("sends the window as two bound values, never inside the SQL text, and uses no unsafe query", () => {
    expect(sql).toMatch(/"at" >= \$\{from\} AND "at" < \$\{until\}/);
    expect(code).not.toMatch(/\$queryRawUnsafe|\$executeRawUnsafe|\$executeRaw\b/);
  });
});
