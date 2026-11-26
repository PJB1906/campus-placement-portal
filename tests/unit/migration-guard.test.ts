// The decision logic behind `npm run check:migrations` (the CI migration guard).
import { describe, expect, it } from "vitest";
import { evaluateMigrations } from "../../scripts/lib/migration-guard";
import { migrationFromParts } from "../../scripts/lib/migrations";

const additive = migrationFromParts({
  name: "0001_add",
  sql: "create table a (id int);",
  rollbackSql: "drop table a;",
  notes: "-- verify: select true",
});
const destructive = migrationFromParts({
  name: "0002_drop",
  sql: "alter table a drop column id;",
  rollbackSql: "alter table a add column id int;",
  notes: "-- verify: select true",
});
const destructiveWithReason = migrationFromParts({
  ...destructive,
  notes: "Destructive change reason: column was never used.\n-- verify: select true",
});

describe("evaluateMigrations", () => {
  it("passes additive migrations", () => {
    expect(evaluateMigrations({ migrations: [additive], allowDestructive: false }).failed).toBe(false);
  });

  it("fails destructive SQL without approval", () => {
    const result = evaluateMigrations({ migrations: [destructiveWithReason], allowDestructive: false });
    expect(result.failed).toBe(true);
    expect(result.lines.join("\n")).toMatch(/0002_drop.*ALTER_DROP/s);
  });

  it("fails destructive SQL with the label but no written reason", () => {
    expect(evaluateMigrations({ migrations: [destructive], allowDestructive: true }).failed).toBe(true);
  });

  it("passes destructive SQL with the label and a written reason", () => {
    expect(evaluateMigrations({ migrations: [destructiveWithReason], allowDestructive: true }).failed).toBe(false);
  });

  it("scans only the changed migrations when a changed set is given", () => {
    const result = evaluateMigrations({
      migrations: [additive, destructive],
      changed: new Set(["0001_add"]),
      existsOnBase: () => false,
      allowDestructive: false,
    });
    expect(result.failed).toBe(false);
    expect(result.lines.join("\n")).not.toMatch(/0002_drop/);
  });

  it("fails when a migration that already exists on the base branch was edited", () => {
    const result = evaluateMigrations({
      migrations: [additive],
      changed: new Set(["0001_add"]),
      existsOnBase: (name) => name === "0001_add",
      allowDestructive: false,
    });
    expect(result.failed).toBe(true);
    expect(result.lines.join("\n")).toMatch(/0001_add.*already exists/);
  });
});
