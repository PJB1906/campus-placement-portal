/**
 * Builds the database from nothing to loaded, using only real, sourced data (DECISIONS D14).
 *
 *   npm run seed                          # local test database (TEST_DATABASE_URL)
 *   npm run seed -- --target dev          # Supabase: dry run, shows what would happen
 *   npm run seed -- --target dev --yes    # Supabase: applies
 *
 * 1. Checks the raw cohort file against its approved checksum, and the benchmark figures against
 *    the pinned NIRF files and the recorded spot-checks.
 * 2. Applies every pending migration through the safe runner: each new one is first dry-run on a
 *    throwaway local database (apply, roll back, re-apply), then applied in one transaction.
 * 3. Loads the cohort and the gated benchmark figures in one transaction (safe to repeat).
 * 4. Runs the reconciliation checks.
 * Never prints connection strings.
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { Client } from "pg";
import { parseArff } from "../../src/lib/arff";
import { describeError, sslFor } from "../lib/db-connection";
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
  const argv = process.argv.slice(2);
  const targetArg = argv.includes("--target") ? argv[argv.indexOf("--target") + 1] : "test";
  if (targetArg !== "test" && targetArg !== "dev") throw new Error("--target must be test or dev");
  const target = targetArg;
  const apply = target === "test" || argv.includes("--yes");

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
  console.log(`  cohort: ${cohort.length} records (checksum ok); benchmarks: ${benchmarks.length} figures`);

  const url = requireEnv(TARGETS[target]);
  const client = new Client({ connectionString: url, ssl: sslFor(url) });
  await client.connect();
  try {
    console.log(`\n== Migrations on ${target}`);
    const all = loadMigrations("prisma/migrations");
    const applied = await appliedMigrations(client);
    const pending = all.filter((m) => !applied.has(m.name));
    console.log(
      `  applied: ${[...applied].join(", ") || "none"}; pending: ${pending.map((m) => m.name).join(", ") || "none"}`,
    );
    if (!apply) {
      console.log(`\nDry run only. Re-run with --yes to apply the migrations and load the data into ${target}.`);
      return;
    }
    for (const [i, m] of all.entries()) {
      if (applied.has(m.name)) {
        await applyMigration(client, m, all.slice(0, i)); // confirms the checksum is unchanged
        continue;
      }
      const report = await checkMigration(requireEnv("TEST_DATABASE_URL"), all, m.name);
      console.log(`  ${m.name}: dry run ok (${report.steps.join(" -> ")})`);
      const result = await applyMigration(client, m, all.slice(0, i));
      console.log(`  ${m.name}: ${result.status}`);
    }

    console.log(`\n== Load real data into ${target}`);
    const result = await loadRealData(client, { cohort, benchmarks, spotChecks, institutes });
    console.log(
      `  cohort records: ${result.cohortRows}; benchmark figures: ${result.benchmarkFigures}; ` +
        `blocked benchmark sources: ${result.blockedSources}`,
    );
    const counts = await client.query<{ kind: string; n: number }>(
      `select kind::text, count(*)::int as n from college group by kind order by kind`,
    );
    console.log(`  colleges: ${counts.rows.map((r) => `${r.kind}=${r.n}`).join(", ")}`);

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
