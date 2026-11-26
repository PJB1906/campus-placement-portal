// Cases found in code review of the destructive-SQL guard. All table names are placeholders.
import { describe, expect, it } from "vitest";
import { findDestructiveStatements, splitStatements } from "../../scripts/lib/destructive-sql";

describe("destructive-sql: review cases", () => {
  it.each([
    [
      "UPDATE whose only WHERE is inside a subquery",
      "UPDATE t SET a = (SELECT b FROM u WHERE u.id = 1);",
      "UPDATE_WITHOUT_WHERE",
    ],
    [
      "DELETE USING whose only WHERE is inside a subquery",
      "DELETE FROM t USING (SELECT id FROM u WHERE x) s;",
      "DELETE_WITHOUT_WHERE",
    ],
    ["DELETE inside a WITH clause", "WITH d AS (DELETE FROM t RETURNING *) SELECT 1;", "DELETE_WITHOUT_WHERE"],
    ["UPDATE inside a WITH clause", "WITH d AS (UPDATE t SET a = 1 RETURNING *) SELECT 1;", "UPDATE_WITHOUT_WHERE"],
    ["UPDATE after a WITH clause", "WITH x AS (SELECT 1) UPDATE t SET a = 1;", "UPDATE_WITHOUT_WHERE"],
    ["DROP inside EXECUTE in a DO block", "DO $$ BEGIN EXECUTE 'DROP TABLE college'; END $$;", "DROP"],
    ["DROP inside EXECUTE format() in a DO block", "DO $$ BEGIN EXECUTE format('DROP TABLE %I', 'x'); END $$;", "DROP"],
    ["column rename", "ALTER TABLE profile RENAME COLUMN email TO mail;", "RENAME"],
    ["table rename", "ALTER TABLE profile RENAME TO person;", "RENAME"],
    ["column type change", "ALTER TABLE job ALTER COLUMN title TYPE int USING 0;", "ALTER_COLUMN_TYPE"],
    [
      "column type change (SET DATA TYPE)",
      "ALTER TABLE job ALTER COLUMN title SET DATA TYPE varchar(10);",
      "ALTER_COLUMN_TYPE",
    ],
    // Second review round.
    ["column type change without the COLUMN keyword", "ALTER TABLE job ALTER title TYPE int;", "ALTER_COLUMN_TYPE"],
    ["SET DATA TYPE without COLUMN", "ALTER TABLE job ALTER title SET DATA TYPE int;", "ALTER_COLUMN_TYPE"],
    ["a quoted column type change", 'ALTER TABLE job ALTER COLUMN "title" TYPE int;', "ALTER_COLUMN_TYPE"],
    ["EXECUTE of an E-string", "DO $$ BEGIN EXECUTE E'DROP TABLE college'; END $$;", "DROP"],
    ["EXECUTE of a variable", "DO $$ DECLARE s text := 'x'; BEGIN EXECUTE s; END $$;", "NEEDS_REVIEW"],
    ["a single-quoted DO body", "DO 'BEGIN EXECUTE ''DROP TABLE college''; END';", "DROP"],
    [
      "a single-quoted SQL function body",
      "CREATE FUNCTION f() RETURNS void LANGUAGE sql AS 'DELETE FROM college';",
      "DELETE_WITHOUT_WHERE",
    ],
    ["MERGE", "MERGE INTO t USING u ON t.id = u.id WHEN MATCHED THEN DELETE;", "NEEDS_REVIEW"],
    ["CREATE RULE", "CREATE RULE r AS ON INSERT TO a DO INSTEAD DELETE FROM college;", "NEEDS_REVIEW"],
    ["turning row-level security off", "ALTER TABLE profile DISABLE ROW LEVEL SECURITY;", "DISABLE_RLS"],
    ["removing forced row-level security", "ALTER TABLE profile NO FORCE ROW LEVEL SECURITY;", "DISABLE_RLS"],
  ])("finds %s", (_label, sql, kind) => {
    expect(findDestructiveStatements(sql).map((f) => f.kind)).toContain(kind);
  });

  it.each([
    ["UPDATE with a top-level WHERE and a subquery", "UPDATE t SET a = (SELECT 1) WHERE id = 1;"],
    ["DELETE inside WITH that has its own WHERE", "WITH d AS (DELETE FROM t WHERE id = 1 RETURNING *) SELECT 1;"],
    ["an upsert", "INSERT INTO t (id, a) VALUES (1, 2) ON CONFLICT (id) DO UPDATE SET a = excluded.a;"],
    ["a read-only WITH", "WITH x AS (SELECT 1) SELECT * FROM x;"],
    ["adding an enum value", `ALTER TYPE "Role" ADD VALUE 'ADMIN';`],
    ["a notice in a DO block that mentions a keyword", "DO $$ BEGIN RAISE NOTICE 'update done, drop nothing'; END $$;"],
    ["turning row-level security on", "ALTER TABLE profile ENABLE ROW LEVEL SECURITY;"],
    ["setting a column default", "ALTER TABLE job ALTER COLUMN title SET DEFAULT 'x';"],
    ["a SQL function body that only reads", "CREATE FUNCTION f() RETURNS int LANGUAGE sql AS 'SELECT 1';"],
  ])("does not flag %s", (_label, sql) => {
    expect(findDestructiveStatements(sql)).toEqual([]);
  });
});

describe("splitStatements", () => {
  it("splits on top-level semicolons only and reports start lines", () => {
    const sql = "-- header\nINSERT INTO t VALUES ('--; not a comment');\nCOMMIT;\nDO $$ BEGIN PERFORM 1; END $$;";
    expect(splitStatements(sql).map((s) => [s.firstWord, s.line])).toEqual([
      ["INSERT", 2],
      ["COMMIT", 3],
      ["DO", 4],
    ]);
  });
});
