// Deleting a row makes the database look for rows that still point at it. Without an index on the pointing column,
// that look reads the whole table, once per deleted row, and the daily deletion of old demos gets slow (D24).
import { afterAll, beforeAll, expect, it } from "vitest";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

let db: ThrowawayDatabase;

beforeAll(async () => {
  db = await migratedDatabase();
});

afterAll(async () => {
  await db?.drop();
});

it("has an index that starts with the column of every foreign key", async () => {
  // A partial index doesn't count: it leaves rows out, so this lookup can't rely on it.
  const { rows } = await db.client.query<{ column: string; indexed: boolean }>(`
    select conrelid::regclass || '.' || attname as column,
           exists (select 1 from pg_index
                   where indrelid = conrelid and indkey[0] = conkey[1] and indpred is null and indisvalid) as indexed
    from pg_constraint
    join pg_attribute on attrelid = conrelid and attnum = conkey[1]
    where contype = 'f' and connamespace = 'public'::regnamespace
    order by 1`);
  expect(rows.length).toBeGreaterThan(10);
  expect(rows.filter((row) => !row.indexed).map((row) => row.column)).toEqual([]);
});
