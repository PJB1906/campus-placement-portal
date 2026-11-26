// schema.prisma and prisma/migrations must describe the same database.
// Applies every migration to a throwaway database, then asks Prisma for the diff to the schema file.
import { spawnSync } from "node:child_process";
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

it("has no drift between the migrations and schema.prisma", () => {
  // prisma.config.ts reads DIRECT_URL; point it at the throwaway database for this one read-only command.
  // Run the pinned Prisma CLI with Node directly: no shell, so no argument quoting issues.
  const result = spawnSync(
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
    { env: { ...process.env, DIRECT_URL: db.url }, encoding: "utf8" },
  );
  // --exit-code: 0 = no difference, 2 = difference, 1 = error.
  expect(result.stdout + result.stderr).not.toMatch(/error/i);
  expect(result.status, `Prisma reported a difference:\n${result.stdout}`).toBe(0);
}, 60_000);
