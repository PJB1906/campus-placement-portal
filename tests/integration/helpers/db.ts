import { config } from "dotenv";
import type { Client } from "pg";
import { applyMigration } from "../../../scripts/lib/migrate-safe-core";
import { loadMigrations } from "../../../scripts/lib/migrations";
import { createThrowawayDatabase, type ThrowawayDatabase } from "../../../scripts/lib/throwaway-db";

config({ path: ".env.local", quiet: true });

/** The local Docker (or CI service) server. Integration tests fail, not skip, when it is missing. */
export function testServerUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set. Start the database with `docker compose up -d`.");
  return url;
}

/** A fresh, empty database. Call `drop()` when done. */
export function freshDatabase(): Promise<ThrowawayDatabase> {
  return createThrowawayDatabase(testServerUrl());
}

/** A fresh database with every migration in prisma/migrations applied through the safe runner. */
export async function migratedDatabase(): Promise<ThrowawayDatabase> {
  const db = await freshDatabase();
  const all = loadMigrations("prisma/migrations");
  for (const [i, m] of all.entries()) await applyMigration(db.client, m, all.slice(0, i));
  return db;
}

/** Runs `sql` and fails unless Postgres rejects it with exactly `code`. */
export async function expectPgError(client: Client, sql: string, params: unknown[], code: string): Promise<void> {
  let caught: unknown;
  try {
    await client.query(sql, params);
  } catch (err) {
    caught = err;
  }
  if (!caught) throw new Error(`Expected Postgres error ${code}, but the statement succeeded:\n${sql}`);
  const actual = (caught as { code?: string }).code;
  if (actual !== code) throw new Error(`Expected Postgres error ${code}, got ${actual}: ${String(caught)}`);
}
