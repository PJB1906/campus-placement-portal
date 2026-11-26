// The reconciliation checks (scripts/lib/reconcile.ts). A small synthetic dataset passes every
// check; each kind of defect is injected inside a rolled-back transaction and must be caught by the
// right check. All people below are made up.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runReconciliation } from "../../scripts/lib/reconcile";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

let db: ThrowawayDatabase;
const ids: Record<string, string> = {};

async function id(sql: string, params: unknown[] = []): Promise<string> {
  const res = await db.client.query<{ id: string }>(sql, params);
  const value = res.rows[0]?.id;
  if (!value) throw new Error(`no id from ${sql}`);
  return value;
}

/** Inserts an application and its events, ending in the last status. */
async function applicationWithEvents(student: string, statuses: string[]): Promise<string> {
  const appId = await id(`insert into application (drive_id, student_id, status) values ($1, $2, $3) returning id`, [
    ids.drive,
    student,
    statuses[statuses.length - 1],
  ]);
  let from: string | null = null;
  for (const to of statuses) {
    const actor = ["WITHDRAWN", "ACCEPTED", "DECLINED", "APPLIED"].includes(to) ? student : ids.recruiter;
    await db.client.query(
      `insert into application_event (application_id, from_status, to_status, actor_id) values ($1, $2, $3, $4)`,
      [appId, from, to, actor],
    );
    from = to;
  }
  return appId;
}

beforeAll(async () => {
  db = await migratedDatabase();
  ids.college = await id(
    `insert into college (name, city, kind, owner_auth_user_id) values ('Test College', 'Pune', 'DEMO', gen_random_uuid()) returning id`,
  );
  const person = (role: string, n: number) =>
    id(`insert into profile (role, college_id, full_name, email) values ($1, $2, $3, $4) returning id`, [
      role,
      role === "STUDENT" ? ids.college : null,
      `Test Person ${n}`,
      `person.${n}@example.test`,
    ]);
  ids.alice = await person("STUDENT", 1);
  ids.bob = await person("STUDENT", 2);
  ids.carol = await person("STUDENT", 4);
  ids.dan = await person("STUDENT", 5);
  ids.recruiter = await person("RECRUITER", 3);
  ids.company = await id(`insert into company (name) values ('Example Company') returning id`);
  ids.job = await id(
    `insert into job (company_id, title, description, location, min_package, max_package, created_by)
     values ($1, 'Analyst', 'Test job', 'Pune', 500000, 700000, $2) returning id`,
    [ids.company, ids.recruiter],
  );
  ids.drive = await id(`insert into drive (job_id, college_id, status) values ($1, $2, 'APPROVED') returning id`, [
    ids.job,
    ids.college,
  ]);
  // All events of one application are inserted in this single transaction-less session, one per
  // statement; the identity sequence orders them even when their timestamps are equal.
  ids.accepted = await applicationWithEvents(ids.alice, [
    "APPLIED",
    "SHORTLISTED",
    "INTERVIEWED",
    "OFFERED",
    "ACCEPTED",
  ]);
  ids.offer = await id(
    `insert into offer (application_id, package, joining_date, status) values ($1, 600000, '2027-07-01', 'ACCEPTED') returning id`,
    [ids.accepted],
  );
  ids.withdrawn = await applicationWithEvents(ids.bob, ["APPLIED", "WITHDRAWN"]);
  ids.rejected = await applicationWithEvents(ids.carol, ["APPLIED", "REJECTED"]);
});

afterAll(async () => {
  await db?.drop();
});

/** Runs `defect` inside a transaction, reconciles, and rolls back. Returns the failing check names. */
async function withDefect(defect: string, params: unknown[] = []): Promise<string[]> {
  await db.client.query("begin");
  try {
    await db.client.query(defect, params);
    const problems = await runReconciliation(db.client);
    return [...new Set(problems.map((p) => p.check_name))].sort();
  } finally {
    await db.client.query("rollback");
  }
}

describe("reconciliation", () => {
  it("passes on an empty database", async () => {
    const empty = await migratedDatabase();
    try {
      expect(await runReconciliation(empty.client)).toEqual([]);
    } finally {
      await empty.drop();
    }
  });

  it("passes on clean data", async () => {
    expect(await runReconciliation(db.client)).toEqual([]);
  });

  it("check 2: an accepted application whose offer is not accepted", async () => {
    expect(await withDefect(`update offer set status = 'DECLINED' where id = $1`, [ids.offer])).toEqual([
      "accepted_application_without_accepted_offer",
    ]);
  });

  it("check 2: an accepted offer on an application that is not accepted", async () => {
    // The application row is changed without an event, so check 4 fires too.
    expect(await withDefect(`update application set status = 'OFFERED' where id = $1`, [ids.accepted])).toEqual([
      "accepted_offer_without_accepted_application",
      "status_differs_from_latest_event",
    ]);
  });

  it.each([
    ["withdrawn", "withdrawn"],
    ["rejected", "rejected"],
  ])("check 3: an offer on a %s application", async (_label, key) => {
    expect(
      await withDefect(`insert into offer (application_id, package, joining_date) values ($1, 500000, '2027-07-01')`, [
        ids[key],
      ]),
    ).toEqual(["offer_on_withdrawn_or_rejected_application"]);
  });

  it.each([
    ["OFFERED", ["APPLIED", "SHORTLISTED", "INTERVIEWED", "OFFERED"]],
    ["DECLINED", ["APPLIED", "SHORTLISTED", "INTERVIEWED", "OFFERED", "DECLINED"]],
  ] as [string, string[]][])("check 5: an application %s without its offer", async (_status, path) => {
    // Status and events agree (so check 4 stays quiet); only the offer is missing.
    await db.client.query("begin");
    try {
      await applicationWithEvents(ids.dan!, path);
      const problems = await runReconciliation(db.client);
      expect([...new Set(problems.map((p) => p.check_name))]).toEqual(["offered_application_without_offer"]);
    } finally {
      await db.client.query("rollback");
    }
  });

  it("check 4: a status changed without an event", async () => {
    expect(await withDefect(`update application set status = 'APPLIED' where id = $1`, [ids.withdrawn])).toEqual([
      "status_differs_from_latest_event",
    ]);
  });

  it("check 4: an application with no events at all", async () => {
    expect(
      await withDefect(`insert into application (drive_id, student_id) values ($1, $2)`, [ids.drive, ids.dan]),
    ).toEqual(["status_differs_from_latest_event"]);
  });

  it("check 4: orders events recorded in the same transaction by insertion, not by chance", async () => {
    // Both events get the same timestamp (the transaction start); only the sequence tells them apart.
    for (let run = 0; run < 10; run++) {
      await db.client.query("begin");
      try {
        const appId = await id(
          `insert into application (drive_id, student_id, status) values ($1, $2, 'SHORTLISTED') returning id`,
          [ids.drive, ids.dan],
        );
        await db.client.query(
          `insert into application_event (application_id, from_status, to_status, actor_id) values ($1, null, 'APPLIED', $2)`,
          [appId, ids.dan],
        );
        await db.client.query(
          `insert into application_event (application_id, from_status, to_status, actor_id) values ($1, 'APPLIED', 'SHORTLISTED', $2)`,
          [appId, ids.recruiter],
        );
        expect(await runReconciliation(db.client)).toEqual([]);
      } finally {
        await db.client.query("rollback");
      }
    }
  });

  it("reports ids only, never names or emails", async () => {
    await db.client.query("begin");
    try {
      await db.client.query(`update offer set status = 'DECLINED' where id = $1`, [ids.offer]);
      const text = JSON.stringify(await runReconciliation(db.client));
      expect(text).not.toMatch(/Test Person|example\.test/);
    } finally {
      await db.client.query("rollback");
    }
  });
});
