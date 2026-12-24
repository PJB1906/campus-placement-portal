// Migration 0007 (Phase 9, PR 9.4) on a database that already holds figures, as the live one does. The safe
// runner's own dry run uses an empty table, so it can't show what happens to rows. All figures are made up.
import { afterEach, beforeEach, expect, it } from "vitest";
import { applyMigration } from "../../scripts/lib/migrate-safe-core";
import { loadMigrations } from "../../scripts/lib/migrations";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { expectPgError, freshDatabase } from "./helpers/db";

const all = loadMigrations("prisma/migrations");
const index = all.findIndex((m) => m.name === "0007_verified_by_values");
const migration = all[index]!;

const INSERT = `insert into benchmark_figure (college_id, programme, year, metric, value, nirf_year, source_url,
    source_sha256, page, table_ref, verified_by)
  select id, 'UG 4-year', $1, 'PLACED', 100, 2026, 'https://example.test/a.pdf', repeat('0', 64), 1, 'table', $2
  from college`;

let db: ThrowawayDatabase;
/** The value besides 'human' that the first rule allows, read from the rule itself. */
let oldValue: string;

const rows = async () => (await db.client.query("select * from benchmark_figure order by year")).rows;

beforeEach(async () => {
  db = await freshDatabase();
  for (const [i, m] of all.slice(0, index).entries()) await applyMigration(db.client, m, all.slice(0, i));
  const { rows: rule } = await db.client.query<{ def: string }>(
    "select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'benchmark_figure_verified_by_values'",
  );
  oldValue = [...rule[0]!.def.matchAll(/'(\w+)'/g)].map((m) => m[1]!).find((v) => v !== "human")!;
  await db.client.query("insert into college (name, city, kind) values ('Example Institute', 'Pune', 'BENCHMARK')");
  await db.client.query(INSERT, ["2022-23", oldValue]);
  await db.client.query(INSERT, ["2023-24", "human"]);
});

afterEach(() => db.drop());

it("renames the value, leaves everything else as it was, and allows only the new values", async () => {
  const [first, second] = await rows();
  await applyMigration(db.client, migration, all.slice(0, index));
  expect(await rows()).toEqual([{ ...first, verified_by: "extraction" }, second]);
  await expectPgError(db.client, INSERT, ["2024-25", oldValue], "23514");
  await db.client.query(INSERT, ["2024-25", "extraction"]);
});

it("can be rolled back without losing anything", async () => {
  const before = await rows();
  await applyMigration(db.client, migration, all.slice(0, index));
  await db.client.query("begin");
  await db.client.query(migration.rollbackSql);
  await db.client.query("commit");
  expect(await rows()).toEqual(before);
  await expectPgError(db.client, INSERT, ["2024-25", "extraction"], "23514");
});
