/**
 * CI guard for migrations. The rules are in scripts/lib/migration-guard.ts; this file only
 * reads the migration folders and asks git what changed.
 *
 *   npm run check:migrations                                   # scan every migration
 *   npm run check:migrations -- --changed-since origin/main    # scan only what changed since a ref
 *
 * ALLOW_DESTRUCTIVE=true (set by CI from the destructive-approved PR label, and on pushes to main,
 * which only happen through approved PRs) allows destructive SQL that has a written reason.
 */
import { execFileSync } from "node:child_process";
import { evaluateMigrations } from "./lib/migration-guard";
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

try {
  const argv = process.argv.slice(2);
  const sinceIndex = argv.indexOf("--changed-since");
  const baseRef = sinceIndex === -1 ? undefined : argv[sinceIndex + 1];
  if (sinceIndex !== -1 && !baseRef) throw new Error("--changed-since needs a git ref.");

  const result = evaluateMigrations({
    migrations: loadMigrations(ROOT),
    changed: baseRef ? changedMigrationNames(baseRef) : undefined,
    existsOnBase: baseRef ? (name) => existsOn(baseRef, name) : undefined,
    allowDestructive: process.env.ALLOW_DESTRUCTIVE === "true",
  });
  for (const line of result.lines) console.log(line);
  if (baseRef) console.log(`(compared with ${baseRef})`);
  process.exitCode = result.failed ? 1 : 0;
} catch (err) {
  console.log(`FAIL ${(err as Error).message}`);
  process.exitCode = 1;
}
