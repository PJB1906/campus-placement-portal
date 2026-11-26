/**
 * Decision logic for the CI migration guard (scripts/check-migrations.ts), kept free of git and
 * file access so it can be unit-tested.
 *
 * A migration fails when:
 * - it already exists on the base branch but was changed (merged migrations never change);
 * - its migration.sql has destructive SQL, unless destructive changes are allowed for this run
 *   (the destructive-approved PR label) AND its NOTES.md has a "Destructive change reason:" line.
 * rollback.sql is not scanned: it is destructive by design.
 */
import { findDestructiveStatements } from "./destructive-sql";
import type { Migration } from "./migrations";

export type GuardInput = {
  migrations: Migration[];
  /** Names changed on this branch. Undefined means scan every migration. */
  changed?: Set<string>;
  /** Whether a migration already exists on the base branch. */
  existsOnBase?: (name: string) => boolean;
  allowDestructive: boolean;
};

export type GuardResult = { failed: boolean; lines: string[] };

const REASON = /^\s*Destructive change reason:\s*\S/im;

export function hasDestructiveReason(m: Migration): boolean {
  return REASON.test(m.notes);
}

export function evaluateMigrations(input: GuardInput): GuardResult {
  const lines: string[] = [];
  let failed = false;

  if (input.changed && input.existsOnBase) {
    for (const name of input.changed) {
      if (input.existsOnBase(name)) {
        lines.push(
          `FAIL ${name}: already exists on the base branch. Merged migrations must not change; add a new one.`,
        );
        failed = true;
      }
    }
  }

  const toScan = input.changed ? input.migrations.filter((m) => input.changed?.has(m.name)) : input.migrations;
  for (const m of toScan) {
    const findings = findDestructiveStatements(m.sql);
    if (findings.length === 0) {
      lines.push(`ok   ${m.name}`);
      continue;
    }
    for (const f of findings) lines.push(`     ${m.name}/migration.sql:${f.line} ${f.kind}`);
    if (input.allowDestructive && hasDestructiveReason(m)) {
      lines.push(`warn ${m.name}: destructive, approved with a written reason.`);
    } else {
      lines.push(
        `FAIL ${m.name}: destructive SQL needs the destructive-approved PR label and a ` +
          `"Destructive change reason:" line in NOTES.md.`,
      );
      failed = true;
    }
  }
  lines.push(`${toScan.length} migration(s) scanned.`);
  return { failed, lines };
}
