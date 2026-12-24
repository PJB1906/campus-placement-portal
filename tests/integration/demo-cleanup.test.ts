// Deleting old demos (Phase 9, PR 9.3), against a database built from the real migrations. Accounts live in
// Supabase's own auth schema, which a plain Postgres doesn't have, so the part of it that matters is made here.
// Demos are built through the app's own functions, so they hold a row in every table a visitor can fill.
// All data is synthetic.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import { runReconciliation } from "../../scripts/lib/reconcile";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { drive as makeDrive, JOB, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";
import { holdOpen, outcome, pause, untilWaitingOrDone } from "./helpers/locks";

const current = vi.hoisted(() => ({ prisma: null as unknown }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));

const { deleteOldDemos } = await import("@/lib/demo/cleanup");
const { changeStage, makeOffer } = await import("@/lib/demo/applications");
const { createOfficer, createRecruiter } = await import("@/lib/demo/world");
const { updateJob } = await import("@/lib/demo/jobs");
const { saveStudentDetail } = await import("@/lib/demo/students");
const { acceptOffer, applyToDrive } = await import("@/lib/demo/student-applications");
const { GET } = await import("@/app/cron/cleanup/route");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const NOW = new Date("2027-03-01T12:00:00Z");
const daysAgo = (days: number, extraMs = 0) => new Date(NOW.getTime() - days * 86_400_000 + extraMs);

const TABLES = [
  "offer",
  "application_event",
  "application",
  "drive",
  "job",
  "student_detail",
  "recruiter_detail",
  "audit_log",
  "profile",
  "company",
  "college",
  "cohort_record",
  "benchmark_figure",
  "usage_event",
  "auth.users",
] as const;

async function counts(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const table of TABLES) {
    out[table] = (await db.client.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]!.n;
  }
  return out;
}

async function account(id: string, createdAt: Date, isAnonymous = true): Promise<void> {
  await db.client.query("insert into auth.users (id, is_anonymous, created_at) values ($1, $2, $3)", [
    id,
    isAnonymous,
    createdAt,
  ]);
}

/** A demo whose student has accepted an offer: it has rows in all eleven tables a visitor can fill. */
async function fullDemo(): Promise<Visitor> {
  const v = await makeVisitor(prisma);
  await saveStudentDetail(prisma, v.STUDENT, {
    branch: "CSE",
    gradYear: gradYearRange().from + 1,
    cgpa: 8,
    skills: ["Python"],
  });
  const driveId = await makeDrive(prisma, v);
  await applyToDrive(prisma, v.STUDENT, { driveId });
  const { id } = await prisma.application.findFirstOrThrow({ where: { driveId } });
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "SHORTLISTED" });
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "INTERVIEWED" });
  const joiningDate = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);
  await makeOffer(prisma, v.RECRUITER, { applicationId: id, offerPackage: 700000, joiningDate });
  await acceptOffer(prisma, v.STUDENT, { applicationId: id });
  return v;
}

/** The same client, counting how often a run was started: trying again would hide what went wrong the first time. */
function countingTries() {
  let started = 0;
  const client = {
    $transaction: (...args: Parameters<typeof prisma.$transaction>) => {
      started++;
      return prisma.$transaction(...args);
    },
  } as unknown as PrismaClient;
  return { client, tries: () => started };
}

/** Waits until the run is in the step that a test made slow. */
async function untilSlowStep(): Promise<void> {
  const sleeping = `select 1 from pg_stat_activity where datname = current_database() and wait_event = 'PgSleep'`;
  for (let i = 0; i < 250; i++) {
    if ((await db.client.query(sleeping)).rowCount) return;
    await pause(20);
  }
  throw new Error("the slow step never started");
}

const usageEvent = (at: Date) =>
  db.client.query(
    "insert into usage_event (at, event_name, route, session_hash) values ($1, 'page_view', '/', repeat('a', 64))",
    [at],
  );

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  current.prisma = prisma;
  await db.client.query(
    "create schema auth; create table auth.users (id uuid primary key, is_anonymous boolean not null, created_at timestamptz not null)",
  );
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

// Each test starts with nothing but one real institute with a figure and one real cohort with a record.
beforeEach(async () => {
  await db.client.query(`truncate ${TABLES.join(", ")} cascade`);
  await db.client.query(`
    with places as (
      insert into college (name, city, kind) values
        ('Example Institute of Testing', 'Testville', 'BENCHMARK'), ('Example dataset', 'Not stated', 'DATASET_COHORT')
      returning id, kind),
    figure as (
      insert into benchmark_figure (college_id, programme, year, metric, value, nirf_year, source_url, source_sha256, page, table_ref, verified_by)
      select id, 'UG 4-year', '2023-24', 'PLACED', 1, 2026, 'https://example.test/a.pdf', repeat('0', 64), 1, 'table', 'human'
      from places where kind = 'BENCHMARK')
    insert into cohort_record (college_id, source_row_no, gender, ssc_percent, ssc_board, hsc_percent, hsc_board, hsc_stream,
      degree_percent, degree_type, work_experience, etest_percent, specialisation, mba_percent, placed)
    select id, 1, 'x', 1, 'x', 1, 'x', 'x', 1, 'x', false, 1, 'x', 1, false from places where kind = 'DATASET_COHORT'`);
});

describe("deleteOldDemos", () => {
  it("deletes an old demo completely, and nothing else", async () => {
    const young = await fullDemo();
    await account(young.STUDENT.authUserId, daysAgo(29));
    const before = await counts();
    const old = await fullDemo();
    await account(old.STUDENT.authUserId, daysAgo(31));
    // The old demo really had something in every table a visitor can fill.
    const both = await counts();
    for (const table of TABLES.slice(0, 11)) expect(both[table], table).toBeGreaterThan(before[table]!);

    const deleted = await deleteOldDemos(prisma, NOW);
    expect(deleted).toEqual({ demos: 1, accounts: 1, usageEvents: 0 });
    // Exactly what was there before the old demo: the young one, the real institute and the real cohort.
    expect(await counts()).toEqual(before);
    expect(await prisma.profile.count({ where: { authUserId: young.STUDENT.authUserId } })).toBe(3);
    expect(await runReconciliation(db.client)).toEqual([]);

    // A second run finds nothing left to do.
    expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 0, accounts: 0, usageEvents: 0 });
    expect(await counts()).toEqual(before);
  });

  it("keeps a demo until it is a full 30 days old", async () => {
    const [justUnder, justOver] = [await makeVisitor(prisma), await makeVisitor(prisma)];
    await account(justUnder.STUDENT.authUserId, daysAgo(30));
    await account(justOver.STUDENT.authUserId, daysAgo(30, -1));
    expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 1, accounts: 1, usageEvents: 0 });
    expect(await prisma.profile.count({ where: { authUserId: justUnder.STUDENT.authUserId } })).toBe(3);
    expect(await prisma.profile.count({ where: { authUserId: justOver.STUDENT.authUserId } })).toBe(0);
  });

  it("deletes an old account that never made a role", async () => {
    await account("00000000-0000-4000-8000-000000000001", daysAgo(31));
    expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 1, accounts: 1, usageEvents: 0 });
    expect((await counts())["auth.users"]).toBe(0);
  });

  it("deletes what an account left behind when it is already gone", async () => {
    const before = await counts();
    await fullDemo();
    expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 1, accounts: 0, usageEvents: 0 });
    expect(await counts()).toEqual(before);
  });

  it("never deletes an account that isn't anonymous, or its records", async () => {
    const v = await fullDemo();
    await account(v.STUDENT.authUserId, daysAgo(400), false);
    const before = await counts();
    expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 0, accounts: 0, usageEvents: 0 });
    expect(await counts()).toEqual(before);
  });

  it("deletes usage events once they are more than 60 days old", async () => {
    await usageEvent(daysAgo(60, -1));
    await usageEvent(daysAgo(60));
    await usageEvent(daysAgo(1));
    expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 0, accounts: 0, usageEvents: 1 });
    expect((await counts()).usage_event).toBe(2);
  });

  it("deletes nothing at all when one step fails", async () => {
    const v = await fullDemo();
    await account(v.STUDENT.authUserId, daysAgo(31));
    await usageEvent(daysAgo(90));
    const before = await counts();
    // The accounts go last, so by then every other row has been deleted within the transaction.
    await db.client.query(`
      create function auth.refuse() returns trigger language plpgsql as $$ begin raise exception 'made-up failure'; end $$;
      create trigger refuse before delete on auth.users for each row execute function auth.refuse()`);
    try {
      await expect(deleteOldDemos(prisma, NOW)).rejects.toThrow(/made-up failure/);
    } finally {
      await db.client.query("drop function auth.refuse() cascade");
    }
    expect(await counts()).toEqual(before);
  });

  it("waits for a visitor who is saving something, then deletes that too", async () => {
    const before = await counts();
    const v = await fullDemo();
    await account(v.STUDENT.authUserId, daysAgo(31));
    // Without waiting, the new job would appear after the old ones were deleted, and stop the whole run.
    const saving = holdOpen(prisma, async (tx) => {
      await tx.job.create({
        data: {
          companyId: v.RECRUITER.companyId!,
          createdBy: v.RECRUITER.profileId,
          title: "Late job",
          description: "Saved while the daily run started.",
          location: "Pune",
          minPackage: 1,
          maxPackage: 2,
        },
      });
    });
    await saving.isHeld;
    const { client, tries } = countingTries();
    const run = outcome(deleteOldDemos(client, NOW));
    await untilWaitingOrDone(db.client, run);
    saving.release();
    await saving.done;
    expect(await run).toBe("done");
    expect(tries()).toBe(1);
    expect(await counts()).toEqual(before);
  });

  it("isn't stopped by an old demo's visitor who saves during a slow run", async () => {
    const before = await counts();
    const v = await fullDemo();
    await account(v.STUDENT.authUserId, daysAgo(31));
    const jobId = (await prisma.job.findFirstOrThrow({ where: { companyId: v.RECRUITER.companyId! } })).id;
    // Longer than the second after which Postgres looks for two sessions waiting for each other.
    await db.client.query(`
      create function auth.slow() returns trigger language plpgsql as $$ begin perform pg_sleep(1.5); return null; end $$;
      create trigger slow before delete on offer for each statement execute function auth.slow()`);
    try {
      const { client, tries } = countingTries();
      const run = outcome(deleteOldDemos(client, NOW));
      await untilSlowStep();
      // Each of these locks its own row first and writes afterwards. (Only the skills change: the rest is locked
      // once a student has applied, and would be refused before writing.)
      const saves = [
        saveStudentDetail(prisma, v.STUDENT, {
          branch: "CSE",
          gradYear: gradYearRange().from + 1,
          cgpa: 8,
          skills: [],
        }),
        updateJob(prisma, v.RECRUITER, { ...JOB, title: "New title", jobId }),
      ].map(outcome);
      expect(await run).toBe("done");
      expect(tries()).toBe(1);
      // The demo is gone, so the saves are refused.
      for (const save of await Promise.all(saves)) expect(save).toBeInstanceOf(Error);
    } finally {
      await db.client.query("drop function auth.slow() cascade");
    }
    expect(await counts()).toEqual(before);
  });

  it("isn't stopped by an old demo's visitor who makes a new role during the run", async () => {
    const authUserId = "00000000-0000-4000-8000-000000000002";
    await account(authUserId, daysAgo(31));
    await createOfficer(prisma, authUserId, { fullName: "Test Officer", collegeName: "Old College", city: "Pune" });
    // The slow step comes after the recruiters' details are deleted, and before the profiles are.
    await db.client.query(`
      create function auth.slow() returns trigger language plpgsql as $$ begin perform pg_sleep(1); return null; end $$;
      create trigger slow before delete on audit_log for each statement execute function auth.slow()`);
    const { client, tries } = countingTries();
    try {
      const run = outcome(deleteOldDemos(client, NOW));
      await untilSlowStep();
      const newRole = createRecruiter(prisma, authUserId, { fullName: "Test Recruiter", companyName: "Late Labs" });
      expect(await run).toBe("done");
      expect(tries()).toBe(1);
      await newRole;
    } finally {
      await db.client.query("drop function auth.slow() cascade");
    }
    // The role was saved after the run, for an account that is gone. The next run deletes it.
    expect(await prisma.profile.count()).toBe(1);
    expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 1, accounts: 0, usageEvents: 0 });
    expect(await prisma.profile.count()).toBe(0);
  });

  it("tries again when a run is cut short", async () => {
    await account("00000000-0000-4000-8000-000000000001", daysAgo(31));
    // Fails twice, then works. A sequence keeps counting even when the transaction is undone.
    await db.client.query(`
      create sequence auth.tries;
      create function auth.refuse() returns trigger language plpgsql as
        $$ begin if nextval('auth.tries') < 3 then raise exception 'made-up failure'; end if; return old; end $$;
      create trigger refuse before delete on auth.users for each row execute function auth.refuse()`);
    try {
      expect(await deleteOldDemos(prisma, NOW)).toEqual({ demos: 1, accounts: 1, usageEvents: 0 });
    } finally {
      await db.client.query("drop function auth.refuse() cascade; drop sequence auth.tries");
    }
  });

  it("stops, instead of deleting every demo, when the accounts are hidden from it", async () => {
    const v = await fullDemo();
    await account(v.STUDENT.authUserId, daysAgo(1));
    const before = await counts();
    // Row security with no policy hides every row from an ordinary role, so each demo would look abandoned.
    const role = `cleanup_test_${process.pid}`;
    await db.client.query(`
      alter table auth.users enable row level security;
      create role ${role} login password 'made-up';
      grant usage on schema auth, public to ${role};
      grant all on all tables in schema auth, public to ${role}`);
    const url = new URL(db.url);
    url.username = role;
    url.password = "made-up";
    const limited = createPrismaClient(url.href);
    try {
      await expect(deleteOldDemos(limited, NOW)).rejects.toThrow(/row-level security policy for table "users"/);
    } finally {
      await limited.$disconnect();
      await db.client.query(
        `alter table auth.users disable row level security; drop owned by ${role}; drop role ${role}`,
      );
    }
    expect(await counts()).toEqual(before);
  });
});

describe("the daily call", () => {
  const SECRET = "made-up-secret-of-decent-length";
  const call = (authorization?: string) =>
    GET(new Request("http://localhost/cron/cleanup", { headers: authorization ? { authorization } : {} }));

  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("CRON_SECRET", SECRET);
    await account("00000000-0000-4000-8000-000000000001", new Date("2020-01-01"));
  });

  it("deletes old demos and answers with counts only", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((line: string) => void lines.push(line));
    const response = await call(`Bearer ${SECRET}`);
    spy.mockRestore();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ demos: 1, accounts: 1, usageEvents: 0 });
    // The guide tells the owner to look for this line. It holds the counts and nothing else.
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({
      at: expect.any(String),
      level: "info",
      scope: "cleanup",
      msg: "old demos deleted",
      ctx: { demos: 1, accounts: 1, usageEvents: 0 },
    });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([
    ["no secret", SECRET, undefined],
    ["a wrong secret", SECRET, "Bearer made-up-secret-of-decent-lengtH"],
    ["the secret without the word Bearer", SECRET, SECRET],
    ["an empty secret where none is set", "", "Bearer "],
    ["the word undefined where none is set", undefined, "Bearer undefined"],
    ["a secret too short to be safe, even if it matches", "short", "Bearer short"],
  ])("refuses a call with %s, and deletes nothing", async (_what, configured, sent) => {
    vi.stubEnv("CRON_SECRET", configured);
    const response = await call(sent);
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("");
    expect((await counts())["auth.users"]).toBe(1);
  });

  it("answers 500 when it fails, and says nothing about why", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => void lines.push(args.join(" ")));
    current.prisma = createPrismaClient("postgresql://made-up-user:made-up-password@127.0.0.1:1/none");
    try {
      const response = await call(`Bearer ${SECRET}`);
      expect(response.status).toBe(500);
      expect(await response.text()).toBe("");
    } finally {
      current.prisma = prisma;
      spy.mockRestore();
    }
    expect(lines.join()).toContain("cleanup failed");
    expect(lines.join()).not.toMatch(/made-up|127\.0\.0\.1/);
  });
});
