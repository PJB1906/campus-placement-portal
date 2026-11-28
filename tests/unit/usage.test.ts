// Usage events (Phase 7, PR 7.1): the fixed event names, route patterns with no ids in them, which
// requests count as a page view, and the session hash. Nothing here touches a database.
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import {
  USAGE_COOKIE_MAX_AGE,
  USAGE_EVENTS,
  UsageEventName,
  PageViewBody,
  hashSession,
  isSessionValue,
  newSessionValue,
  routePattern,
  sameOrigin,
} from "@/lib/usage";

describe("event names", () => {
  it("are exactly the four Phase 7 events", () => {
    expect([...USAGE_EVENTS]).toEqual(["page_view", "apply", "drive_approved", "offer_accepted"]);
  });

  it("refuses any other name", () => {
    for (const name of USAGE_EVENTS) expect(UsageEventName.safeParse(name).success).toBe(true);
    for (const name of ["", "PAGE_VIEW", "login", "page_view ", "withdraw"]) {
      expect(UsageEventName.safeParse(name).success).toBe(false);
    }
  });
});

describe("routePattern", () => {
  it("keeps known pages as they are", () => {
    for (const path of ["/", "/benchmarks", "/student/drives", "/officer/reports", "/recruiter/jobs/new"]) {
      expect(routePattern(path)).toBe(path);
    }
  });

  it("replaces a job id with [id]", () => {
    expect(routePattern("/recruiter/jobs/8f3a2c1e-0000-4000-8000-000000000001")).toBe("/recruiter/jobs/[id]");
  });

  it("ignores a trailing slash", () => {
    expect(routePattern("/student/")).toBe("/student");
  });

  it("stores anything else as 'other', so no id or typed text reaches the table", () => {
    for (const path of [
      "/recruiter/jobs/a/b",
      "/recruiter/jobs//",
      "/student/drives/8f3a2c1e-0000-4000-8000-000000000001",
      "/test.student@example.test",
      "/officer/reports/export",
      "/nope",
      "",
    ]) {
      expect(routePattern(path)).toBe("other");
    }
  });

  it("knows every page in src/app", () => {
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full);
        else if (entry === "page.tsx") pages.push(full);
      }
    };
    walk("src/app");
    expect(pages.length).toBeGreaterThan(10);
    for (const page of pages) {
      const dir = relative("src/app", join(page, "..")).split(sep).join("/");
      const route = dir === "" ? "/" : `/${dir}`;
      // A dynamic folder such as [id] stands for any value.
      const sample = route.replace(/\[[^\]]+\]/g, "8f3a2c1e-0000-4000-8000-000000000001");
      expect(routePattern(sample), route).toBe(route);
      // 0006 refuses a route over 100 characters.
      expect(route.length).toBeLessThanOrEqual(100);
    }
  });
});

describe("the page-view report", () => {
  it("takes one path, starting with a slash, of reasonable length", () => {
    expect(PageViewBody.safeParse({ path: "/student" }).success).toBe(true);
    for (const body of [{}, { path: "" }, { path: "student" }, { path: `/${"x".repeat(300)}` }, { path: 1 }, null]) {
      expect(PageViewBody.safeParse(body).success).toBe(false);
    }
  });

  it("is accepted only from this site's own pages", () => {
    const req = (origin: string | null) => ({
      headers: new Headers(origin ? { origin } : {}),
      nextUrl: new URL("https://portal.example.test/usage/page-view"),
    });
    expect(sameOrigin(req("https://portal.example.test"))).toBe(true);
    expect(sameOrigin(req("https://elsewhere.example.test"))).toBe(false);
    expect(sameOrigin(req("http://portal.example.test"))).toBe(false);
    expect(sameOrigin(req(null))).toBe(false);
  });

  it("needs a usage cookie this site could have set", () => {
    expect(isSessionValue(newSessionValue())).toBe(true);
    for (const v of [undefined, "", "abc", `${newSessionValue()}x`, "a".repeat(42) + "!"]) {
      expect(isSessionValue(v)).toBe(false);
    }
  });
});

describe("the session value and its hash", () => {
  it("is a fresh random value each time, long enough not to be guessed", () => {
    const a = newSessionValue();
    const b = newSessionValue();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 random bytes
  });

  it("is stored only as a SHA-256 hash, never as itself", () => {
    const value = newSessionValue();
    const hash = hashSession(value);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashSession(value));
    expect(hash).not.toContain(value);
    // Known answer, so the hash function can't be swapped silently.
    expect(hashSession("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("lasts one day, so one visitor can't be followed across days", () => {
    expect(USAGE_COOKIE_MAX_AGE).toBe(24 * 60 * 60);
  });
});
