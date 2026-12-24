/**
 * Loads the real, sourced data (DECISIONS D14): the anonymised cohort and the gated NIRF figures.
 *
 *   npm run seed                          # local test database: applies pending migrations, then loads
 *   npm run seed -- --target dev          # Supabase: dry run (inputs, migrations, nothing written)
 *   npm run seed -- --target dev --yes    # Supabase: loads the data
 *
 * Locally it applies pending migrations through the safe runner (each dry-run first), except destructive ones:
 * it refuses those, so apply them first with `npm run migrate:safe -- <name> --apply --allow-destructive`.
 * On Supabase it never applies migrations: apply each one with `npm run migrate:safe -- <name> --target dev
 * --apply` first; the seed refuses to run while any are pending. The load is one transaction and safe to
 * repeat; the counts show rows actually written. Never prints connection strings.
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { Client } from "pg";
import { parseArff } from "../../src/lib/arff";
import { describeError, isLocalUrl, sslFor } from "../lib/db-connection";
import { applyMigration, checkMigration } from "../lib/migrate-safe-core";
import { loadMigrations } from "../lib/migrations";
import { runReconciliation } from "../lib/reconcile";
import { validateBenchmarks, validateSpotChecks } from "./lib/benchmarks";
import { cohortRowsFromArff } from "./lib/cohort";
import { assertRepoRoot, verifiedPresent } from "./lib/local-files";
import { loadRealData, type InstituteInfo } from "./lib/load";
import { NIRF_FILES, SOURCES } from "./lib/sources";

config({ path: ".env.local", quiet: true });

const TARGETS = { test: "TEST_DATABASE_URL", dev: "DIRECT_URL" } as const;
const USAGE = "Usage: npm run seed -- [--target test|dev] [--yes]";

function parseArgs(argv: string[]): { target: "test" | "dev"; yes: boolean } {
  let target = "test";
  let yes = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--target") target = argv[++i] ?? "";
    else if (arg === "--yes") yes = true;
    else throw new Error(`Unknown argument ${arg}. ${USAGE}`);
  }
  if (target !== "test" && target !== "dev") throw new Error(USAGE);
  return { target, yes };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env.local.`);
  return value;
}

async function appliedMigrations(client: Client): Promise<Set<string>> {
  const res = await client
    .query<{ name: string }>(`select name from migrate_safe.applied`)
    .catch((err: { code?: string }) => {
      if (err.code === "42P01" || err.code === "3F000") return { rows: [] as { name: string }[] };
      throw err;
    });
  return new Set(res.rows.map((r) => r.name));
}

async function main() {
  assertRepoRoot();
  const { target, yes } = parseArgs(process.argv.slice(2));
  const url = requireEnv(TARGETS[target]);
  if (target === "test" && !isLocalUrl(url)) {
    throw new Error("TEST_DATABASE_URL must point at a local server; use --target dev for Supabase");
  }

  console.log("== Inputs");
  const cohortSource = SOURCES.find((s) => s.id === "openml-43307");
  if (!cohortSource || !(await verifiedPresent(cohortSource))) {
    throw new Error("the cohort file is missing or changed; run `npm run seed:download` first");
  }
  const arff = parseArff(readFileSync(cohortSource.path, "utf8"));
  const cohort = cohortRowsFromArff(
    arff.header.attributes.map((a) => a.name),
    arff.rows,
  );
  const pinned = [...NIRF_FILES];
  const benchmarks = validateBenchmarks(JSON.parse(readFileSync("data/benchmarks.json", "utf8")), pinned);
  const spotChecks = validateSpotChecks(
    JSON.parse(readFileSync("data/benchmarks.spotcheck.json", "utf8")),
    pinned.map((f) => f.sha256),
  );
  const institutes: InstituteInfo = Object.fromEntries(
    NIRF_FILES.map((f) => [f.institute, { city: f.city, nirfPage: f.nirfPage }]),
  );
  console.log(`  cohort file: ${cohort.length} records (checksum ok); benchmark file: ${benchmarks.length} figures`);

  const client = new Client({ connectionString: url, ssl: sslFor(url) });
  await client.connect();
  try {
    console.log(`\n== Migrations on ${target}`);
    const all = loadMigrations("prisma/migrations");
    const applied = await appliedMigrations(client);
    const pending = all.filter((m) => !applied.has(m.name));
    console.log(`  applied: ${[...applied].join(", ") || "none"}`);
    console.log(`  pending: ${pending.map((m) => m.name).join(", ") || "none"}`);
    if (target === "dev" && pending.length > 0) {
      throw new Error(
        `apply pending migrations to dev first, one at a time: npm run migrate:safe -- <name> --target dev --apply`,
      );
    }
    if (target === "dev" && !yes) {
      console.log("\nDry run only: nothing was written. Re-run with --yes to load the data into dev.");
      return;
    }
    for (const [i, m] of all.entries()) {
      if (applied.has(m.name)) {
        await applyMigration(client, m, all.slice(0, i)); // confirms the recorded checksum is unchanged
        continue;
      }
      const report = await checkMigration(requireEnv("TEST_DATABASE_URL"), all, m.name);
      console.log(`  ${m.name}: dry run ok (${report.steps.join(" -> ")})`);
      console.log(`  ${m.name}: ${(await applyMigration(client, m, all.slice(0, i))).status}`);
    }

    console.log(`\n== Load real data into ${target}`);
    const result = await loadRealData(client, { cohort, benchmarks, spotChecks, institutes });
    console.log(
      `  written: ${result.cohortInserted} cohort records, ${result.benchmarkInserted} benchmark figures added, ` +
        `${result.benchmarkUpdated} updated; blocked benchmark sources: ${result.blockedSources}`,
    );
    const counts = await client.query<{ what: string; n: number }>(
      `select 'cohort records' as what, count(*)::int as n from cohort_record
       union all select 'benchmark figures', count(*)::int from benchmark_figure
       union all select 'colleges', count(*)::int from college`,
    );
    console.log(`  now in ${target}: ${counts.rows.map((r) => `${r.what} ${r.n}`).join(", ")}`);

    console.log("\n== Reconciliation");
    const problems = await runReconciliation(client);
    if (problems.length === 0) console.log("  ok: no problems");
    for (const p of problems) console.log(`  ${p.check_name}: ${p.entity_id} ${p.detail}`);
    if (problems.length > 0) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(`seed FAILED: ${describeError(err)}`);
  process.exitCode = 1;
});
