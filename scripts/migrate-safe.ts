/**
 * Safe migration runner (docs/DECISIONS.md D6, D12).
 *
 *   npm run migrate:safe -- <migration-name> [--target test|dev] [--apply] [--allow-destructive]
 *
 * 1. Check: prints the planned statements, then dry-runs the migration on a throwaway local
 *    database (replay earlier ones, apply, rollback, confirm the schema is restored, re-apply).
 * 2. Shows the target: which migrations it already has, and its row counts.
 * 3. Only with --apply: applies the migration to the target in one transaction, with the
 *    NOTES.md verify queries inside it, then runs them once more, read-only, after commit.
 *
 * Targets: `test` = TEST_DATABASE_URL (local Docker, the default); `dev` = DIRECT_URL (Supabase).
 * Destructive SQL is refused unless NOTES.md has a "Destructive change reason:" line AND
 * --allow-destructive is passed (after the PR carrying the destructive-approved label is merged).
 * Never prints connection strings. rollback.sql is only ever run on the throwaway database.
 */
import { config } from "dotenv";
import { Client } from "pg";
import { describeError, sslFor } from "./lib/db-connection";
import { splitStatements } from "./lib/destructive-sql";
import { applyMigration, checkMigration, publicRowCounts, runVerifyQueries } from "./lib/migrate-safe-core";
import { hasDestructiveReason } from "./lib/migration-guard";
import { loadMigrations } from "./lib/migrations";

config({ path: ".env.local", quiet: true });

const TARGETS = { test: "TEST_DATABASE_URL", dev: "DIRECT_URL" } as const;
type Target = keyof typeof TARGETS;
const USAGE = "Usage: npm run migrate:safe -- <migration-name> [--target test|dev] [--apply] [--allow-destructive]";

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  let target = "test";
  let apply = false;
  let allowDestructive = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--target") target = argv[++i] ?? "";
    else if (arg === "--apply") apply = true;
    else if (arg === "--allow-destructive") allowDestructive = true;
    else if (arg.startsWith("--")) throw new Error(`Unknown option ${arg}. ${USAGE}`);
    else positional.push(arg);
  }
  const [name, ...extra] = positional;
  if (!name || extra.length > 0 || !Object.hasOwn(TARGETS, target)) throw new Error(USAGE);
  return { name, target: target as Target, apply, allowDestructive };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env.local.`);
  return value;
}

async function main() {
  const { name, target, apply, allowDestructive } = parseArgs(process.argv.slice(2));
  const all = loadMigrations("prisma/migrations");
  const index = all.findIndex((m) => m.name === name);
  const migration = all[index];
  if (!migration) throw new Error(`No migration folder named ${name}.`);
  if (allowDestructive && !hasDestructiveReason(migration)) {
    throw new Error(`--allow-destructive needs a "Destructive change reason:" line in ${name}/NOTES.md.`);
  }

  console.log(`== ${name} (sha256 ${migration.checksum.slice(0, 12)})`);
  const statements = splitStatements(migration.sql);
  console.log(`Planned change: ${statements.length} statements`);
  for (const s of statements) console.log(`  ${s.raw.split("\n")[0]?.trim()}`);

  console.log("\n== Check on a throwaway local database");
  const report = await checkMigration(requireEnv("TEST_DATABASE_URL"), all, name, { allowDestructive });
  console.log(`  ok: ${report.steps.join(" -> ")}`);

  console.log(`\n== Target: ${target} (${TARGETS[target]})`);
  const url = requireEnv(TARGETS[target]);
  const client = new Client({ connectionString: url, ssl: sslFor(url) });
  await client.connect();
  try {
    // Only "the ledger does not exist yet" means nothing is applied; any other error is reported.
    const ledger = await client
      .query<{ name: string }>(`select name from migrate_safe.applied order by name`)
      .catch((err: { code?: string }) => {
        if (err.code === "42P01" || err.code === "3F000") return { rows: [] as { name: string }[] };
        throw err;
      });
    console.log(`  already applied: ${ledger.rows.map((r) => r.name).join(", ") || "none"}`);
    const counts = Object.entries(await publicRowCounts(client));
    console.log(`  row counts: ${counts.length ? counts.map(([t, n]) => `${t}=${n}`).join(", ") : "no tables"}`);

    if (!apply) {
      console.log(`\nDry run only. Re-run with --apply to apply ${name} to ${target}.`);
      return;
    }

    console.log(`\n== Apply to ${target}`);
    const result = await applyMigration(client, migration, all.slice(0, index));
    console.log(`  ${result.status}`);
    await client.query("begin read only");
    try {
      await runVerifyQueries(client, migration);
    } finally {
      await client.query("rollback");
    }
    console.log(`  verify: ${migration.verifyQueries.length} queries passed after commit`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(`migrate-safe FAILED: ${describeError(err)}`);
  process.exitCode = 1;
});
