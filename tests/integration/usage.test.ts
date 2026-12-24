// Usage events (Phase 7, PR 7.1) against a database built from the real migrations, including 0006's
// rules on the usage_event table. The last block is Phase 7's "done when": the real apply, approve and
// accept actions run, and then neither the usage_event rows nor the captured log output may hold a
// name, an email, a profile id, the visitor's auth user id or the raw session cookie.
// Only the request plumbing is replaced (getActor, getViewer, getPrisma, refresh, cookies, after, redirect).
// All data is synthetic.
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { expectPgError, migratedDatabase } from "./helpers/db";
import { drive as makeDrive, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";

const current = vi.hoisted(() => ({
  prisma: null as unknown,
  actor: null as unknown,
  cookie: undefined as string | undefined,
  cookiesSet: [] as [name: string, value: string][],
  pending: [] as Promise<unknown>[],
}));
vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => null }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "cpp_usage" && current.cookie ? { name, value: current.cookie } : undefined),
    set: (name: string, value: string) => void current.cookiesSet.push([name, value]),
  }),
}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  // Runs the deferred work straight away; the test waits for it before reading the table.
  after: (fn: () => unknown) => {
    current.pending.push(Promise.resolve().then(fn));
  },
}));

const { hashSession, newSessionValue, recordUsage } = await import("@/lib/usage");
const { changeStage, makeOffer } = await import("@/lib/demo/applications");
const { saveStudentDetail } = await import("@/lib/demo/students");
const studentActions = await import("@/app/actions/students");
const officerActions = await import("@/app/actions/officer");
const { POST } = await import("@/app/usage/page-view/route");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const IDLE = { status: "idle" } as const;
const PROFILE = { branch: "CSE", gradYear: gradYearRange().from + 1, cgpa: 8, skills: ["Python"] };
const JOINING = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);

const visitor = () => makeVisitor(prisma);

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, val] of Object.entries(fields)) data.append(k, val);
  return data;
}

async function settle() {
  await Promise.all(current.pending.splice(0));
}

/** Captures every console line written while `run` runs. */
async function captureLogs(run: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const spies = (["debug", "info", "warn", "error", "log"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    }),
  );
  try {
    await run();
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
  return lines.join("\n");
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  current.prisma = prisma;
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

beforeEach(async () => {
  current.actor = null;
  current.cookie = undefined;
  current.pending = [];
  await prisma.usageEvent.deleteMany({});
});

afterEach(settle);

// Each case looks at the whole table, so a report stored under some made-up session would show too. The first
// case does store a row: the others can't pass just because nothing ever reaches the table here.
describe("a page-view report", () => {
  const SITE = "http://localhost:3100";
  const BODY = JSON.stringify({ path: "/student" });

  async function send(origin: string, cookie: string | undefined, body: string): Promise<number> {
    current.cookie = cookie;
    const request = new NextRequest(`${SITE}/usage/page-view`, { method: "POST", headers: { origin }, body });
    const response = await POST(request);
    await settle();
    return response.status;
  }

  it("is stored once, under its cookie's hash", async () => {
    const cookie = newSessionValue();
    expect(await send(SITE, cookie, BODY)).toBe(204);
    expect(await prisma.usageEvent.findMany()).toEqual([
      expect.objectContaining({
        eventName: "page_view",
        role: null,
        route: "/student",
        sessionHash: hashSession(cookie),
      }),
    ]);
  });

  it.each([
    { why: "has no usage cookie", origin: SITE, cookie: undefined, body: BODY },
    { why: "has a cookie the proxy couldn't have set", origin: SITE, cookie: "guessed", body: BODY },
    { why: "comes from another site", origin: "https://elsewhere.example.test", cookie: newSessionValue(), body: BODY },
    {
      why: "is over 1 KB",
      origin: SITE,
      cookie: newSessionValue(),
      body: JSON.stringify({ path: "/student", extra: "x".repeat(1100) }),
    },
  ])("is answered the same but stored nowhere when it $why", async ({ origin, cookie, body }) => {
    expect(await send(origin, cookie, body)).toBe(204);
    expect(await prisma.usageEvent.count()).toBe(0);
  });
});

describe("recordUsage", () => {
  it("writes the event with the session's hash, never the session value itself", async () => {
    const value = newSessionValue();
    await recordUsage(prisma, { eventName: "page_view", role: "STUDENT", route: "/student", sessionValue: value });
    const rows = await prisma.usageEvent.findMany();
    expect(rows).toEqual([
      expect.objectContaining({
        eventName: "page_view",
        role: "STUDENT",
        route: "/student",
        sessionHash: hashSession(value),
      }),
    ]);
    expect(JSON.stringify(rows)).not.toContain(value);
  });

  it("refuses an unknown event name without writing anything and without throwing", async () => {
    const logs = await captureLogs(() =>
      recordUsage(prisma, { eventName: "login" as never, role: null, route: "/", sessionValue: newSessionValue() }),
    );
    expect(await prisma.usageEvent.count()).toBe(0);
    expect(logs).toContain("usage event not recorded");
  });

  it("checks the name before the database is asked at all", async () => {
    const spy = vi.spyOn(prisma.usageEvent, "create");
    try {
      await captureLogs(() =>
        recordUsage(prisma, { eventName: "login" as never, role: null, route: "/", sessionValue: newSessionValue() }),
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("logs the error's kind only, never its message, which could repeat a value", async () => {
    const spy = vi.spyOn(prisma.usageEvent, "create").mockRejectedValue(new Error("failed for route /secret-marker"));
    try {
      const logs = await captureLogs(() =>
        recordUsage(prisma, { eventName: "apply", role: "STUDENT", route: "/", sessionValue: newSessionValue() }),
      );
      expect(logs).toContain("usage event not recorded");
      expect(logs).not.toContain("secret-marker");
    } finally {
      spy.mockRestore();
    }
  });

  it("never throws when the database is down, and logs no values", async () => {
    const broken = createPrismaClient("postgresql://nobody:nopass@127.0.0.1:1/none");
    const value = newSessionValue();
    try {
      const logs = await captureLogs(() =>
        recordUsage(broken, { eventName: "apply", role: "STUDENT", route: "/student/drives", sessionValue: value }),
      );
      expect(logs).toContain("usage event not recorded");
      expect(logs).not.toContain(value);
      expect(logs).not.toContain(hashSession(value));
      expect(logs).not.toContain("nopass");
    } finally {
      await broken.$disconnect();
    }
  });
});

describe("the database's own rules (0006)", () => {
  const insert = `insert into usage_event (event_name, role, route, session_hash) values ($1, null, $2, $3)`;
  const HASH = "a".repeat(64);

  it("accepts the four event names", async () => {
    for (const name of ["page_view", "apply", "drive_approved", "offer_accepted"]) {
      await db.client.query(insert, [name, "/", HASH]);
    }
    expect(await prisma.usageEvent.count()).toBe(4);
  });

  it("refuses any other event name", async () => {
    await expectPgError(db.client, insert, ["login", "/", HASH], "23514");
  });

  it("refuses a session hash that isn't a SHA-256 hex digest, so a raw value can't be stored", async () => {
    await expectPgError(db.client, insert, ["page_view", "/", newSessionValue()], "23514");
    await expectPgError(db.client, insert, ["page_view", "/", "A".repeat(64)], "23514");
  });

  it("refuses a route longer than 100 characters", async () => {
    await expectPgError(db.client, insert, ["page_view", `/${"x".repeat(100)}`, HASH], "23514");
  });
});

describe("Phase 7 done when: the recorded flows leave no personal data in usage_event or the logs", () => {
  it("records apply, drive approved and offer accepted, with patterns and hashes only", async () => {
    const v: Visitor = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    const value = newSessionValue();
    current.cookie = value;
    let applicationId = "";

    const logs = await captureLogs(async () => {
      // The officer approves a requested drive.
      const driveId = await makeDrive(prisma, v, {}, "REQUESTED");
      current.actor = v.OFFICER;
      expect(await officerActions.approveDriveAction(IDLE, form({ driveId }))).toMatchObject({ status: "ok" });

      // The student applies (the action ends with a redirect).
      current.actor = v.STUDENT;
      await expect(studentActions.applyAction(IDLE, form({ driveId }))).rejects.toMatchObject({
        to: "/student/applications",
      });
      // It leaves a message for the next page, by a fixed name that says nothing about anyone.
      expect(current.cookiesSet).toEqual([["message", "applied"]]);
      const app = await prisma.application.findFirstOrThrow({ where: { driveId } });
      applicationId = app.id;

      // The recruiter makes an offer; the student accepts it.
      await changeStage(prisma, v.RECRUITER, { applicationId, to: "SHORTLISTED" });
      await changeStage(prisma, v.RECRUITER, { applicationId, to: "INTERVIEWED" });
      await makeOffer(prisma, v.RECRUITER, { applicationId, offerPackage: 700000, joiningDate: JOINING });
      expect(await studentActions.acceptOfferAction(IDLE, form({ applicationId, confirm: "on" }))).toMatchObject({
        status: "ok",
      });

      // A refused action records nothing.
      current.actor = v.RECRUITER;
      expect(await officerActions.approveDriveAction(IDLE, form({ driveId }))).toMatchObject({ status: "error" });
      await settle();
    });

    const rows = await prisma.usageEvent.findMany({ orderBy: { at: "asc" } });
    expect(rows.map((r) => [r.eventName, r.role, r.route, r.sessionHash])).toEqual([
      ["drive_approved", "OFFICER", "/officer/drives", hashSession(value)],
      ["apply", "STUDENT", "/student/drives", hashSession(value)],
      ["offer_accepted", "STUDENT", "/student/applications", hashSession(value)],
    ]);

    const offer = await prisma.offer.findFirstOrThrow({ where: { applicationId } });
    const college = await prisma.college.findUniqueOrThrow({ where: { id: v.collegeId } });
    const forbidden = [
      "Test Student",
      "Test Officer",
      "Test Recruiter",
      "Sunrise College",
      "Example Labs",
      "@example.test",
      v.STUDENT.profileId,
      v.OFFICER.profileId,
      v.RECRUITER.profileId,
      v.STUDENT.authUserId,
      college.id,
      applicationId,
      offer.id,
      value,
    ];
    const stored = JSON.stringify(await db.client.query("select * from usage_event").then((r) => r.rows));
    for (const text of forbidden) {
      expect(stored, `usage_event holds ${text}`).not.toContain(text);
      expect(logs, `the logs hold ${text}`).not.toContain(text);
    }
  });

  it("records nothing when the action is refused", async () => {
    const v = await visitor();
    await saveStudentDetail(prisma, v.STUDENT, PROFILE);
    current.cookie = newSessionValue();
    // Still requested, so the student can't apply yet.
    const driveId = await makeDrive(prisma, v, {}, "REQUESTED");
    current.actor = v.STUDENT;
    expect(await studentActions.applyAction(IDLE, form({ driveId }))).toMatchObject({ status: "error" });
    await settle();
    expect(await prisma.usageEvent.count()).toBe(0);
  });

  it("never fails the visitor's action when recording fails", async () => {
    const v = await visitor();
    current.cookie = newSessionValue();
    const driveId = await makeDrive(prisma, v, {}, "REQUESTED");
    current.actor = v.OFFICER;
    const spy = vi.spyOn(prisma.usageEvent, "create").mockRejectedValue(new Error("database is busy"));
    try {
      const logs = await captureLogs(async () => {
        expect(await officerActions.approveDriveAction(IDLE, form({ driveId }))).toMatchObject({ status: "ok" });
        await settle();
      });
      expect(logs).toContain("usage event not recorded");
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.drive.findUniqueOrThrow({ where: { id: driveId } })).toMatchObject({ status: "APPROVED" });
  });

  it("uses a fresh random value when the usage cookie is missing or isn't one the proxy could set", async () => {
    const v = await visitor();
    current.actor = v.OFFICER;
    const guessable = "test.student@example.test";
    for (const cookie of [undefined, undefined, guessable]) {
      current.cookie = cookie;
      const driveId = await makeDrive(prisma, v, {}, "REQUESTED");
      await officerActions.approveDriveAction(IDLE, form({ driveId }));
      await settle();
    }
    const hashes = (await prisma.usageEvent.findMany()).map((r) => r.sessionHash);
    expect(hashes).toHaveLength(3);
    expect(new Set(hashes).size).toBe(3);
    expect(hashes).not.toContain(hashSession(guessable));
  });
});
