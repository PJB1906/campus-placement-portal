// schema.prisma and prisma/migrations must describe the same database.
// Applies every migration to a throwaway database, then asks Prisma for the diff to the schema file.
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

let db: ThrowawayDatabase;

/** Runs the pinned Prisma CLI with Node directly (no shell) against `url`. */
function prismaDiff(url: string) {
  return spawnSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "prisma/schema.prisma",
      "--exit-code",
    ],
    { env: { ...process.env, PRISMA_DIFF_URL: url }, encoding: "utf8" },
  );
}

beforeAll(async () => {
  db = await migratedDatabase();
});

afterAll(async () => {
  await db?.drop();
});

it("has no drift between the migrations and schema.prisma", () => {
  // prisma.config.ts reads PRISMA_DIFF_URL; point it at the throwaway database.
  const result = prismaDiff(db.url);
  // --exit-code: 0 = no difference, 2 = difference, 1 = error.
  expect(result.stdout + result.stderr).not.toMatch(/error/i);
  expect(result.status, `Prisma reported a difference:\n${result.stdout}`).toBe(0);
}, 60_000);

it("refuses to point the Prisma CLI at a non-local database", () => {
  // Guards against `prisma migrate reset` or `db push` ever reaching Supabase.
  const result = prismaDiff("postgresql://u@db.remote.example.test:5432/postgres");
  expect(result.status).not.toBe(0);
  expect(result.stdout + result.stderr).toMatch(/local database/i);
}, 60_000);
