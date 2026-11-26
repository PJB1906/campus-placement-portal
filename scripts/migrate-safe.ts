/**
 * Safe migration runner (PLAN.md section 5, DECISIONS D6).
 *
 *   npm run migrate:safe -- <migration-name> [--target test|dev] [--apply]
 *
 * 1. Check: prints the planned statements, then dry-runs the migration on a throwaway local
 *    database (replay earlier ones, apply, rollback, confirm the schema is restored, re-apply).
 * 2. Shows the target: which migrations it already has, and its row counts.
 * 3. Only with --apply: applies the migration to the target in one transaction, with the
 *    NOTES.md verify queries inside it, then runs them once more after commit.
 *
 * Targets: `test` = TEST_DATABASE_URL (local Docker, the default); `dev` = DIRECT_URL (Supabase).
 * Never prints connection strings. rollback.sql is only ever run on the throwaway database.
 */
import { config } from "dotenv";
import { Client } from "pg";
import { describeError, sslFor } from "./lib/db-connection";
import { applyMigration, checkMigration, publicRowCounts, runVerifyQueries } from "./lib/migrate-safe-core";
import { loadMigrations, type Migration } from "./lib/migrations";

config({ path: ".env.local", quiet: true });

const TARGETS = { test: "TEST_DATABASE_URL", dev: "DIRECT_URL" } as const;
type Target = keyof typeof TARGETS;

function parseArgs(argv: string[]) {
  const name = argv.find((a) => !a.startsWith("--"));
  const targetIndex = argv.indexOf("--target");
  const target = (targetIndex === -1 ? "test" : argv[targetIndex + 1]) as Target;
  if (!name || !(target in TARGETS)) {
    throw new Error("Usage: npm run migrate:safe -- <migration-name> [--target test|dev] [--apply]");
  }
  return { name, target, apply: argv.includes("--apply") };
}

function plannedStatements(m: Migration): string[] {
  return m.sql
    .replace(/--[^\n]*/g, "")
    .split(";")
    .map((s) => s.trim().split("\n")[0]?.trim() ?? "")
    .filter(Boolean);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env.local.`);
  return value;
}

async function main() {
  const { name, target, apply } = parseArgs(process.argv.slice(2));
  const all = loadMigrations("prisma/migrations");
  const index = all.findIndex((m) => m.name === name);
  const migration = all[index];
  if (!migration) throw new Error(`No migration folder named ${name}.`);

  console.log(`== ${name} (sha256 ${migration.checksum.slice(0, 12)})`);
  const statements = plannedStatements(migration);
  console.log(`Planned change: ${statements.length} statements`);
  for (const s of statements) console.log(`  ${s}`);

  console.log("\n== Check on a throwaway local database");
  const report = await checkMigration(requireEnv("TEST_DATABASE_URL"), all, name);
  console.log(`  ok: ${report.steps.join(" -> ")}`);

  console.log(`\n== Target: ${target} (${TARGETS[target]})`);
  const url = requireEnv(TARGETS[target]);
  const client = new Client({ connectionString: url, ssl: sslFor(url) });
  await client.connect();
  try {
    const ledger = await client
      .query<{ name: string }>(`select name from migrate_safe.applied order by name`)
      .catch(() => ({ rows: [] as { name: string }[] }));
    console.log(`  already applied: ${ledger.rows.map((r) => r.name).join(", ") || "none"}`);
    const counts = await publicRowCounts(client);
    const tables = Object.entries(counts);
    console.log(`  row counts: ${tables.length ? tables.map(([t, n]) => `${t}=${n}`).join(", ") : "no tables"}`);

    if (!apply) {
      console.log(`\nDry run only. Re-run with --apply to apply ${name} to ${target}.`);
      return;
    }

    console.log(`\n== Apply to ${target}`);
    const result = await applyMigration(client, migration, all.slice(0, index));
    console.log(`  ${result.status}`);
    await runVerifyQueries(client, migration);
    console.log(`  verify: ${migration.verifyQueries.length} queries passed after commit`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(`migrate-safe FAILED: ${describeError(err)}`);
  process.exitCode = 1;
});
