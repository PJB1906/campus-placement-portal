// Database rules of the data model, checked against the real 0001_init migration.
// Postgres error codes: 23505 unique, 23503 foreign key, 23514 check, 22P02 bad enum value.
// All people and companies below are synthetic.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { expectPgError, migratedDatabase } from "./helpers/db";

let db: ThrowawayDatabase;
const ids: Record<string, string> = {};

async function insertReturningId(sql: string, params: unknown[] = []): Promise<string> {
  const res = await db.client.query<{ id: string }>(sql, params);
  const id = res.rows[0]?.id;
  if (!id) throw new Error(`no id returned by: ${sql}`);
  return id;
}

const COHORT_INSERT = `insert into cohort_record (college_id, source_row_no, gender, ssc_percent, ssc_board,
    hsc_percent, hsc_board, hsc_stream, degree_percent, degree_type, work_experience, etest_percent,
    specialisation, mba_percent, placed, salary)
  values ($1, $2, 'M', 60, 'Central', 60, 'Others', 'Science', 60, 'Sci&Tech', false, 60, 'Mkt&Fin', $3, $4, $5)`;

beforeAll(async () => {
  db = await migratedDatabase();
  // A minimal valid chain: college -> profiles -> company -> job -> drive -> application -> event -> offer.
  ids.college = await insertReturningId(
    `insert into college (name, city, kind, owner_auth_user_id) values ('Demo College A', 'Pune', 'DEMO', gen_random_uuid()) returning id`,
  );
  ids.student = await insertReturningId(
    `insert into profile (role, college_id, full_name, email)
     values ('STUDENT', $1, 'Test Student One', 'student.one@example.test') returning id`,
    [ids.college],
  );
  ids.student2 = await insertReturningId(
    `insert into profile (role, college_id, full_name, email)
     values ('STUDENT', $1, 'Test Student Two', 'student.two@example.test') returning id`,
    [ids.college],
  );
  ids.recruiter = await insertReturningId(
    `insert into profile (role, full_name, email)
     values ('RECRUITER', 'Test Recruiter One', 'recruiter.one@example.test') returning id`,
  );
  ids.company = await insertReturningId(`insert into company (name) values ('Example Company') returning id`);
  ids.job = await insertReturningId(
    `insert into job (company_id, title, description, location, min_package, max_package, created_by)
     values ($1, 'Graduate Engineer', 'Synthetic job', 'Pune', 400000, 600000, $2) returning id`,
    [ids.company, ids.recruiter],
  );
  ids.drive = await insertReturningId(`insert into drive (job_id, college_id) values ($1, $2) returning id`, [
    ids.job,
    ids.college,
  ]);
  ids.application = await insertReturningId(
    `insert into application (drive_id, student_id) values ($1, $2) returning id`,
    [ids.drive, ids.student],
  );
  await db.client.query(
    `insert into application_event (application_id, from_status, to_status, actor_id) values ($1, null, 'APPLIED', $2)`,
    [ids.application, ids.student],
  );
  await db.client.query(`insert into offer (application_id, package, joining_date) values ($1, 500000, '2027-07-01')`, [
    ids.application,
  ]);
  await db.client.query(
    `insert into student_detail (profile_id, branch, grad_year, cgpa) values ($1, 'CSE', 2027, 8.5)`,
    [ids.student],
  );
  await db.client.query(COHORT_INSERT, [ids.college, 1, 70, true, 270000]);
  await db.client.query(COHORT_INSERT, [ids.college, 2, 55, false, null]);
});

afterAll(async () => {
  await db?.drop();
});

describe("0001_init constraints", () => {
  it("accepts a valid chain of rows and fills in the defaults", async () => {
    const res = await db.client.query(
      `select a.status, d.status as drive_status, o.status as offer_status, j.min_cgpa, j.allowed_branches, s.skills
       from application a
       join drive d on d.id = a.drive_id
       join job j on j.id = d.job_id
       join offer o on o.application_id = a.id
       join student_detail s on s.profile_id = a.student_id
       where a.id = $1`,
      [ids.application],
    );
    expect(res.rows[0]).toEqual({
      status: "APPLIED",
      drive_status: "REQUESTED",
      offer_status: "OPEN",
      min_cgpa: "0.00",
      allowed_branches: [],
      skills: [],
    });
  });

  it("rejects a second application by the same student to the same drive", async () => {
    await expectPgError(
      db.client,
      `insert into application (drive_id, student_id) values ($1, $2)`,
      [ids.drive, ids.student],
      "23505",
    );
  });

  it("rejects a second offer on the same application", async () => {
    await expectPgError(
      db.client,
      `insert into offer (application_id, package, joining_date) values ($1, 450000, '2027-07-01')`,
      [ids.application],
      "23505",
    );
  });

  it.each([0, -1])("rejects an offer package of %s", async (pkg) => {
    const otherApplication = await insertReturningId(
      `insert into application (drive_id, student_id) values ($1, $2) returning id`,
      [ids.drive, ids.student2],
    );
    try {
      await expectPgError(
        db.client,
        `insert into offer (application_id, package, joining_date) values ($1, $2, '2027-07-01')`,
        [otherApplication, pkg],
        "23514",
      );
    } finally {
      await db.client.query(`delete from application where id = $1`, [otherApplication]);
    }
  });

  it.each([
    ["a min_package of 0", 0, 100000],
    ["a negative min_package", -5, 100000],
    ["min_package above max_package", 700000, 600000],
  ])("rejects a job with %s", async (_label, min, max) => {
    await expectPgError(
      db.client,
      `insert into job (company_id, title, description, location, min_package, max_package, created_by)
       values ($1, 'T', 'D', 'Pune', $2, $3, $4)`,
      [ids.company, min, max, ids.recruiter],
      "23514",
    );
  });

  it("rejects a job min_cgpa above 10", async () => {
    await expectPgError(
      db.client,
      `insert into job (company_id, title, description, location, min_package, max_package, min_cgpa, created_by)
       values ($1, 'T', 'D', 'Pune', 1, 2, 10.5, $2)`,
      [ids.company, ids.recruiter],
      "23514",
    );
  });

  it.each([10.01, -0.5])("rejects a student cgpa of %s", async (cgpa) => {
    await expectPgError(
      db.client,
      `insert into student_detail (profile_id, branch, grad_year, cgpa) values ($1, 'CSE', 2027, $2)`,
      [ids.student2, cgpa],
      "23514",
    );
  });

  it.each([1999, 2101])("rejects a graduation year of %s", async (year) => {
    await expectPgError(
      db.client,
      `insert into student_detail (profile_id, branch, grad_year, cgpa) values ($1, 'CSE', $2, 7)`,
      [ids.student2, year],
      "23514",
    );
  });

  it("rejects a null allowed_branches list on a job", async () => {
    await expectPgError(
      db.client,
      `insert into job (company_id, title, description, location, min_package, max_package, allowed_branches, created_by)
       values ($1, 'T', 'D', 'Pune', 1, 2, null, $2)`,
      [ids.company, ids.recruiter],
      "23514",
    );
  });

  it("rejects a null skills list", async () => {
    await expectPgError(
      db.client,
      `insert into student_detail (profile_id, branch, grad_year, cgpa, skills) values ($1, 'CSE', 2027, 7, null)`,
      [ids.student2],
      "23514",
    );
  });

  it("rejects an unknown application status", async () => {
    await expectPgError(
      db.client,
      `insert into application (drive_id, student_id, status) values ($1, $2, 'HIRED')`,
      [ids.drive, ids.student2],
      "22P02",
    );
  });

  it("rejects an unknown drive status", async () => {
    await expectPgError(
      db.client,
      `insert into drive (job_id, college_id, status) values ($1, $2, 'OPEN')`,
      [ids.job, ids.college],
      "22P02",
    );
  });

  it("rejects an application for a drive that does not exist", async () => {
    await expectPgError(
      db.client,
      `insert into application (drive_id, student_id) values (gen_random_uuid(), $1)`,
      [ids.student2],
      "23503",
    );
  });

  it("rejects an offer for an application that does not exist", async () => {
    await expectPgError(
      db.client,
      `insert into offer (application_id, package, joining_date) values (gen_random_uuid(), 1, '2027-01-01')`,
      [],
      "23503",
    );
  });

  it("rejects an event whose actor does not exist", async () => {
    await expectPgError(
      db.client,
      `insert into application_event (application_id, to_status, actor_id) values ($1, 'SHORTLISTED', gen_random_uuid())`,
      [ids.application],
      "23503",
    );
  });

  it("rejects an event whose from and to status are the same", async () => {
    await expectPgError(
      db.client,
      `insert into application_event (application_id, from_status, to_status, actor_id)
       values ($1, 'APPLIED', 'APPLIED', $2)`,
      [ids.application, ids.recruiter],
      "23514",
    );
  });

  it("rejects a duplicate profile email", async () => {
    await expectPgError(
      db.client,
      `insert into profile (role, full_name, email) values ('STUDENT', 'Test Duplicate', 'student.one@example.test')`,
      [],
      "23505",
    );
  });

  it.each([
    ["a salary on an unplaced cohort record", 50, false, 250000],
    ["a cohort salary of 0", 50, true, 0],
    ["a cohort percentage above 100", 101, true, 250000],
  ])("rejects %s", async (_label, mbaPercent, placed, salary) => {
    await expectPgError(db.client, COHORT_INSERT, [ids.college, 9001, mbaPercent, placed, salary], "23514");
  });

  it("enables row-level security with no policies on every table", async () => {
    const res = await db.client.query<{ relname: string; rls: boolean; policies: number }>(
      `select c.relname, c.relrowsecurity as rls,
              (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies
       from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`,
    );
    // Every table, including ones added by later migrations, must follow D13.
    expect(res.rows.length).toBeGreaterThan(0);
    for (const row of res.rows) expect(row, row.relname).toMatchObject({ rls: true, policies: 0 });
  });

  it("shows no rows to a non-owner role, like Supabase's anon and authenticated roles", async () => {
    const role = `msafe_reader_${Date.now()}`;
    await db.client.query(`create role ${role} nologin`);
    try {
      await db.client.query(`grant usage on schema public to ${role}`);
      await db.client.query(`grant select, update on all tables in schema public to ${role}`);
      // The owner (the app's connection) does see rows, so a zero below means RLS, not an empty table.
      const ownerSees = await db.client.query<{ n: number }>(`select count(*)::int as n from profile`);
      expect(ownerSees.rows[0]?.n).toBeGreaterThan(0);
      await db.client.query("begin");
      await db.client.query(`set local role ${role}`);
      const seen = await db.client.query<{ n: number }>(`select count(*)::int as n from profile`);
      const updated = await db.client.query(`update application set status = 'SHORTLISTED'`);
      await db.client.query("rollback");
      expect(seen.rows[0]?.n).toBe(0);
      expect(updated.rowCount).toBe(0);
    } finally {
      await db.client.query("rollback").catch(() => {});
      await db.client.query(`revoke all on all tables in schema public from ${role}`);
      await db.client.query(`revoke usage on schema public from ${role}`);
      await db.client.query(`drop role ${role}`);
    }
  });

  it("rejects a duplicate cohort source row number", async () => {
    await expectPgError(db.client, COHORT_INSERT, [ids.college, 1, 60, false, null], "23505");
  });
});

describe("0002_benchmark_figure constraints", () => {
  const INSERT = `insert into benchmark_figure (college_id, programme, year, metric, value, nirf_year, source_url,
      source_sha256, page, table_ref, verified_by) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`;
  const good = (collegeId: string): unknown[] => [
    collegeId,
    "UG 4-year",
    "2024-25",
    "PLACED",
    100,
    2026,
    "https://www.example.test/a.pdf",
    "a".repeat(64),
    1,
    "UG table",
    "extraction",
  ];
  let benchmarkCollege = "";

  beforeAll(async () => {
    benchmarkCollege = await insertReturningId(
      `insert into college (name, city, kind) values ('Example Benchmark Institute', 'Chennai', 'BENCHMARK') returning id`,
    );
    await db.client.query(INSERT, good(benchmarkCollege));
  });

  // Index of each column in good(): 1 programme, 2 year, 4 value, 5 nirf_year, 6 source_url, 7 sha, 8 page, 9 table_ref, 10 verified_by
  it.each([
    ["a negative value", 4, -1],
    ["a page of 0", 8, 0],
    ["a year that is not consecutive", 2, "2024-99"],
    ["a year without the second part", 2, "2024"],
    ["an edition before NIRF existed", 5, 2015],
    ["a non-https source", 6, "http://www.example.test/a.pdf"],
    ["a bad checksum", 7, "xyz"],
    ["an unknown verified_by", 10, "someone"],
    ["a blank programme", 1, "  "],
    ["a blank table reference", 9, ""],
  ])("rejects %s", async (_label, column, value) => {
    const row = good(benchmarkCollege);
    row[column] = value;
    row[2] = column === 2 ? value : "2023-24"; // keep the natural key unique unless the year is under test
    await expectPgError(db.client, INSERT, row, "23514");
  });

  it("rejects the same figure twice for one college, programme, year, metric and edition", async () => {
    await expectPgError(db.client, INSERT, good(benchmarkCollege), "23505");
  });

  it("rejects a second college with the same name and kind", async () => {
    await expectPgError(
      db.client,
      `insert into college (name, city, kind) values ('Example Benchmark Institute', 'Delhi', 'BENCHMARK')`,
      [],
      "23505",
    );
  });
});
