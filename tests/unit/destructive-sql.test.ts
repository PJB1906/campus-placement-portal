import { describe, expect, it } from "vitest";
import { findDestructiveStatements, type FindingKind } from "../../scripts/lib/destructive-sql";

// Expected findings are written by hand from the migration-safety acceptance criteria (migration rules).
// Table and column names are made up. Review-found cases (RENAME, type changes, CTEs) are in
// destructive-sql-review.test.ts.

type Kind = FindingKind;

const KEYWORD: Record<Kind, string> = {
  DROP: "drop",
  TRUNCATE: "truncate",
  ALTER_DROP: "drop",
  RENAME: "rename",
  ALTER_COLUMN_TYPE: "type",
  DISABLE_RLS: "row level security",
  NEEDS_REVIEW: "",
  DELETE_WITHOUT_WHERE: "delete",
  UPDATE_WITHOUT_WHERE: "update",
};

describe("findDestructiveStatements: true positives", () => {
  it.each<[label: string, sql: string, kind: Kind]>([
    ["DROP TABLE", "DROP TABLE students;", "DROP"],
    ["lowercase drop index", "drop index idx_students_email;", "DROP"],
    ["DROP TYPE", "DROP TYPE application_status;", "DROP"],
    ["DROP SCHEMA", "DROP SCHEMA demo CASCADE;", "DROP"],
    ["mixed case DROP VIEW without semicolon", "Drop View placement_summary", "DROP"],
    ["DROP after leading whitespace", "   \n\t DROP TABLE drives;", "DROP"],
    ["TRUNCATE", "TRUNCATE drives;", "TRUNCATE"],
    ["lowercase truncate without semicolon", "truncate table offers, applications", "TRUNCATE"],
    ["ALTER TABLE DROP COLUMN", "ALTER TABLE students DROP COLUMN cgpa;", "ALTER_DROP"],
    ["ALTER TABLE DROP CONSTRAINT", "ALTER TABLE students DROP CONSTRAINT students_email_key;", "ALTER_DROP"],
    ["ALTER COLUMN DROP NOT NULL", "ALTER TABLE students ALTER COLUMN cgpa DROP NOT NULL;", "ALTER_DROP"],
    ["ALTER COLUMN DROP DEFAULT", "alter table students alter column cgpa drop default;", "ALTER_DROP"],
    ["ALTER TYPE with DROP", "ALTER TYPE address DROP ATTRIBUTE city;", "ALTER_DROP"],
    ["ALTER with DROP after an ADD", "ALTER TABLE students ADD COLUMN batch int, DROP COLUMN year;", "ALTER_DROP"],
    ["DELETE without WHERE", "DELETE FROM applications;", "DELETE_WITHOUT_WHERE"],
    ["lowercase delete without semicolon", "delete from applications", "DELETE_WITHOUT_WHERE"],
    ["DELETE with WHERE only in a line comment", "DELETE FROM t -- WHERE id = 1", "DELETE_WITHOUT_WHERE"],
    ["DELETE with WHERE only in a block comment", "DELETE FROM t /* WHERE id = 1 */;", "DELETE_WITHOUT_WHERE"],
    ["DELETE with WHERE only in a string", "DELETE FROM t RETURNING 'where';", "DELETE_WITHOUT_WHERE"],
    ["UPDATE without WHERE", "UPDATE students SET cgpa = 0;", "UPDATE_WITHOUT_WHERE"],
    ["lowercase update without semicolon", "update students set cgpa = 0", "UPDATE_WITHOUT_WHERE"],
    ["UPDATE with WHERE only in a string", "UPDATE t SET note = 'where';", "UPDATE_WITHOUT_WHERE"],
    ["UPDATE with WHERE only in a quoted identifier", 'UPDATE t SET "where" = 1;', "UPDATE_WITHOUT_WHERE"],
    ["UPDATE with WHERE only in a comment", "UPDATE t SET a = 1 -- where id = 2\n;", "UPDATE_WITHOUT_WHERE"],
  ])("%s", (_label, sql, kind) => {
    const findings = findDestructiveStatements(sql);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe(kind);
    expect(findings[0]?.statement.toLowerCase()).toContain(KEYWORD[kind]);
  });
});

describe("findDestructiveStatements: dollar-quoted bodies are scanned", () => {
  it.each<[label: string, sql: string]>([
    ["DO block with $$", "DO $$ BEGIN DROP TABLE x; END $$;"],
    ["DO block with a tag", "DO $migrate$\nBEGIN\n  DROP TABLE x;\nEND\n$migrate$;"],
    ["function body", "CREATE FUNCTION wipe() RETURNS void AS $fn$ BEGIN DROP TABLE x; END $fn$ LANGUAGE plpgsql;"],
  ])("finds the DROP hidden in a %s", (_label, sql) => {
    const kinds = findDestructiveStatements(sql).map((f) => f.kind);
    expect(kinds).toContain("DROP");
  });

  it.each<[label: string, sql: string]>([
    ["$$ body", "UPDATE t SET body = $$a; b$$ WHERE id = 1;"],
    ["tagged body", "DELETE FROM t WHERE note = $tag$x; y$tag$;"],
  ])("does not split the outer statement on a ; inside a %s", (_label, sql) => {
    expect(findDestructiveStatements(sql)).toEqual([]);
  });
});

describe("findDestructiveStatements: false positives", () => {
  it.each<[label: string, sql: string]>([
    ["empty input", ""],
    ["whitespace only", "  \n\n  "],
    ["only a line comment", "-- DROP TABLE students;"],
    ["DROP in a line comment before a CREATE", "-- DROP TABLE x\nCREATE TABLE a (id int);"],
    ["trailing line comment with DELETE", "CREATE TABLE a (id int); -- DELETE FROM a"],
    ["block comment on one line", "/* DROP TABLE x; TRUNCATE y; */ CREATE TABLE a (id int);"],
    ["block comment over several lines", "/*\n  DROP TABLE x;\n  DELETE FROM y;\n  UPDATE z SET a = 1;\n*/\nSELECT 1;"],
    ["string with '' escape and ;", "INSERT INTO t VALUES ('DROP TABLE x; it''s fine');"],
    ["string with only TRUNCATE", "SELECT 'TRUNCATE students';"],
    ["string with DELETE after an escape", "INSERT INTO t (note) VALUES ('it''s; DELETE FROM t');"],
    ["double-quoted identifiers", 'CREATE TABLE t ("drop" int, "delete" text, "truncate" text);'],
    ["ALTER ADD COLUMN named drop", 'ALTER TABLE t ADD COLUMN "drop" int;'],
    ["ALTER ADD COLUMN with default 'drop'", "ALTER TABLE t ADD COLUMN note text DEFAULT 'drop';"],
    ["word containing drop", "ALTER TABLE t ADD COLUMN dropout_rate numeric;"],
    ["words containing delete and update", "CREATE TABLE deleted_items (id int, updated_at timestamptz);"],
    ["index on updated_at", "CREATE INDEX idx_t_updated_at ON t (updated_at);"],
    ["enum with DROPPED value", "CREATE TYPE drive_status AS ENUM ('DRAFT', 'DROPPED');"],
    ["ALTER ADD CONSTRAINT", "ALTER TABLE t ADD CONSTRAINT t_x_positive CHECK (x > 0);"],
    ["UPDATE with WHERE", "UPDATE t SET a = 1 WHERE id = 2;"],
    ["lowercase update with where", "update t set a = 1 where id = 2"],
    ["UPDATE with WHERE on a later line", "UPDATE t\n  SET a = 1\n  WHERE id = 2;"],
    ["DELETE with WHERE", "DELETE FROM t WHERE x;"],
    ["INSERT", "INSERT INTO t (a, b) VALUES (1, 'x');"],
  ])("no finding for %s", (_label, sql) => {
    expect(findDestructiveStatements(sql)).toEqual([]);
  });

  it("returns [] for a realistic additive migration with comments", () => {
    const sql = [
      "-- Migration: add drives and applications",
      "/* Additive only. Rollback drops these in rollback.sql,",
      "   which this check does not scan. */",
      "CREATE TYPE application_status AS ENUM ('APPLIED', 'SHORTLISTED', 'WITHDRAWN');",
      "",
      "CREATE TABLE drives (",
      "  id uuid PRIMARY KEY,",
      "  title text NOT NULL, -- e.g. 'Drop-in session'",
      "  dropout_rate numeric,",
      "  created_at timestamptz NOT NULL DEFAULT now(),",
      "  updated_at timestamptz NOT NULL DEFAULT now()",
      ");",
      "",
      "CREATE TABLE applications (",
      "  id uuid PRIMARY KEY,",
      "  drive_id uuid NOT NULL REFERENCES drives (id),",
      "  status application_status NOT NULL DEFAULT 'APPLIED'",
      ");",
      "CREATE INDEX idx_applications_drive ON applications (drive_id);",
      "ALTER TABLE applications ADD COLUMN note text;",
      "ALTER TABLE applications ADD CONSTRAINT applications_note_len CHECK (char_length(note) < 500);",
      "INSERT INTO drives (id, title) VALUES ('00000000-0000-0000-0000-000000000001', 'Demo; not a DROP');",
      "UPDATE drives SET title = 'Demo drive' WHERE id = '00000000-0000-0000-0000-000000000001';",
    ].join("\n");
    expect(findDestructiveStatements(sql)).toEqual([]);
  });
});

describe("findDestructiveStatements: line numbers and multiple findings", () => {
  it.each<[label: string, sql: string, line: number]>([
    ["first line", "DROP TABLE x;", 1],
    ["after blank lines and a comment", "\n\n-- comment\n  DROP TABLE x;", 4],
    ["after a block comment spanning lines", "/* one\ntwo\nthree */\nTRUNCATE x;", 4],
    ["after a block comment on the same line", "/* one\ntwo */ TRUNCATE x;", 2],
    ["second statement on the same line", "CREATE TABLE a (id int); DROP TABLE b;", 1],
    ["after a string spanning lines", "INSERT INTO t VALUES ('a\nb\nc');\nDELETE FROM t;", 4],
    ["after a dollar body spanning lines", "DO $$\nBEGIN\n  PERFORM 1;\nEND\n$$;\nUPDATE t SET a = 1;", 6],
    ["statement that spans lines reports its first line", "\nUPDATE t\n  SET a = 1\n;", 2],
  ])("reports the start line %s", (_label, sql, line) => {
    const findings = findDestructiveStatements(sql);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.line).toBe(line);
  });

  it("reports every finding in order with its kind and start line", () => {
    const sql = [
      "-- header comment", // 1
      "CREATE TABLE a (id int);", // 2
      "", // 3
      "DROP TABLE b;", // 4
      "/* a block", // 5
      "   comment */ TRUNCATE c;", // 6
      "UPDATE d", // 7
      "  SET x = 1;", // 8
      "ALTER TABLE e DROP COLUMN f; DELETE FROM g", // 9
    ].join("\n");

    const findings = findDestructiveStatements(sql);
    expect(findings.map(({ kind, line }) => ({ kind, line }))).toEqual([
      { kind: "DROP", line: 4 },
      { kind: "TRUNCATE", line: 6 },
      { kind: "UPDATE_WITHOUT_WHERE", line: 7 },
      { kind: "ALTER_DROP", line: 9 },
      { kind: "DELETE_WITHOUT_WHERE", line: 9 },
    ]);
    for (const finding of findings) {
      expect(finding.statement.toLowerCase()).toContain(KEYWORD[finding.kind]);
      expect(finding.statement).toBe(finding.statement.trim());
    }
  });

  it("keeps safe statements between findings out of the result", () => {
    const sql = "DELETE FROM a;\nDELETE FROM b WHERE id = 1;\nUPDATE c SET x = 1 WHERE id = 2;\nUPDATE d SET x = 1;";
    expect(findDestructiveStatements(sql).map(({ kind, line }) => ({ kind, line }))).toEqual([
      { kind: "DELETE_WITHOUT_WHERE", line: 1 },
      { kind: "UPDATE_WITHOUT_WHERE", line: 4 },
    ]);
  });
});
