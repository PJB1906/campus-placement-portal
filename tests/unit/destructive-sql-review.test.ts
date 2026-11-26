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
