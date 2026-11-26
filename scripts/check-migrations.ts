/**
 * CI guard for migrations (PLAN.md section 5, rule 4). Fails when:
 * - a migration folder is badly named or lacks migration.sql, rollback.sql or NOTES.md;
 * - a migration that already exists on the base branch was edited (add a new one instead);
 * - a new or changed migration.sql contains DROP, TRUNCATE, ALTER ... DROP, or DELETE/UPDATE
 *   without WHERE, unless ALLOW_DESTRUCTIVE=true (set by CI from the `destructive-approved` PR label)
 *   AND its NOTES.md has a "Destructive change reason:" line.
 * rollback.sql is not scanned: it is destructive by design.
 *
 *   npm run check:migrations                                   # scan every migration
 *   npm run check:migrations -- --changed-since origin/main    # scan only what this branch changed
 */
import { execFileSync } from "node:child_process";
import { findDestructiveStatements } from "./lib/destructive-sql";
import { loadMigrations } from "./lib/migrations";

const ROOT = "prisma/migrations";

function changedMigrationNames(baseRef: string): Set<string> {
  const out = execFileSync("git", ["diff", "--name-only", `${baseRef}...HEAD`, "--", ROOT], { encoding: "utf8" });
  return new Set(
    out
      .split("\n")
      .map((path) => path.split("/")[2])
      .filter((name): name is string => Boolean(name)),
  );
}

function existsOn(ref: string, name: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", `${ref}:${ROOT}/${name}/migration.sql`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function main(): number {
  const argv = process.argv.slice(2);
  const sinceIndex = argv.indexOf("--changed-since");
  const baseRef = sinceIndex === -1 ? undefined : argv[sinceIndex + 1];
  const allowDestructive = process.env.ALLOW_DESTRUCTIVE === "true";

  const all = loadMigrations(ROOT);
  const changed = baseRef ? changedMigrationNames(baseRef) : undefined;
  const toScan = changed ? all.filter((m) => changed.has(m.name)) : all;
  let failed = false;

  if (baseRef && changed) {
    for (const name of changed) {
      if (existsOn(baseRef, name)) {
        console.log(
          `FAIL ${name}: already exists on ${baseRef}. Applied migrations must not change; add a new migration.`,
        );
        failed = true;
      }
    }
  }

  for (const m of toScan) {
    const findings = findDestructiveStatements(m.sql);
    if (findings.length === 0) {
      console.log(`ok   ${m.name}`);
      continue;
    }
    for (const f of findings) console.log(`     ${m.name}/migration.sql:${f.line} ${f.kind}`);
    const reason = /^\s*Destructive change reason:\s*\S/im.test(m.notes);
    if (allowDestructive && reason) {
      console.log(`warn ${m.name}: destructive, approved by label with a written reason.`);
    } else {
      console.log(
        `FAIL ${m.name}: destructive SQL needs the destructive-approved PR label and a ` +
          `"Destructive change reason:" line in NOTES.md.`,
      );
      failed = true;
    }
  }
  console.log(`${toScan.length} migration(s) scanned${baseRef ? ` (changed since ${baseRef})` : ""}.`);
  return failed ? 1 : 0;
}

try {
  process.exitCode = main();
} catch (err) {
  console.log(`FAIL ${(err as Error).message}`);
  process.exitCode = 1;
}
