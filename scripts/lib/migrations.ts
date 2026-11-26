/**
 * Reads migration folders: prisma/migrations/NNNN_name/{migration.sql, rollback.sql, NOTES.md}.
 * Every folder must have all three files (CLAUDE.md hard rule).
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export type Migration = {
  name: string;
  sql: string;
  rollbackSql: string;
  notes: string;
  /** sha256 of migration.sql. The ledger stores it, so an applied file can never change silently. */
  checksum: string;
  /** Queries from `-- verify:` lines in NOTES.md. Each must return one row whose first column is true. */
  verifyQueries: string[];
};

const FOLDER_NAME = /^\d{4}_[a-z0-9_]+$/;
const REQUIRED_FILES = ["migration.sql", "rollback.sql", "NOTES.md"] as const;

export function parseVerifyQueries(notes: string): string[] {
  return notes
    .split(/\r?\n/)
    .map((line) => /^\s*--\s*verify:\s*(.+?)\s*$/i.exec(line)?.[1])
    .filter((q): q is string => Boolean(q));
}

export function migrationFromParts(parts: {
  name: string;
  sql: string;
  rollbackSql: string;
  notes: string;
}): Migration {
  return {
    name: parts.name,
    sql: parts.sql,
    rollbackSql: parts.rollbackSql,
    notes: parts.notes,
    checksum: createHash("sha256").update(parts.sql).digest("hex"),
    verifyQueries: parseVerifyQueries(parts.notes),
  };
}

/** All migrations under `root`, sorted by folder name. Throws on a bad name or a missing file. */
export function loadMigrations(root: string): Migration[] {
  const folders = readdirSync(root)
    .filter((entry) => statSync(join(root, entry)).isDirectory())
    .sort();
  return folders.map((name) => {
    if (!FOLDER_NAME.test(name)) {
      throw new Error(`Bad migration folder name "${name}": expected NNNN_snake_case, e.g. 0002_add_offer_index.`);
    }
    for (const file of REQUIRED_FILES) {
      if (!existsSync(join(root, name, file))) throw new Error(`Migration ${name} is missing ${file}.`);
    }
    const read = (file: string) => readFileSync(join(root, name, file), "utf8");
    const migration = migrationFromParts({
      name,
      sql: read("migration.sql"),
      rollbackSql: read("rollback.sql"),
      notes: read("NOTES.md"),
    });
    if (migration.verifyQueries.length === 0) {
      throw new Error(`Migration ${name}: NOTES.md has no "-- verify:" queries.`);
    }
    return migration;
  });
}
