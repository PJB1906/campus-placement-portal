/**
 * Core of the safe migration runner (docs/DECISIONS.md D6, D12).
 *
 * applyMigration: one explicit transaction that checks the ledger, runs migration.sql, records it,
 *   runs the NOTES.md verify queries (read-only) and confirms existing tables kept their row counts.
 *   Any failure rolls everything back, so a migration is never half-applied.
 * checkMigration: a full dry run on a throwaway local database: replay earlier migrations,
 *   apply, run rollback.sql, confirm the schema is exactly as before, then apply again.
 */
import { createHash } from "node:crypto";
import type { Client, QueryArrayConfig } from "pg";
import { findDestructiveStatements, splitStatements, type Finding } from "./destructive-sql";
import type { Migration } from "./migrations";
import { createThrowawayDatabase } from "./throwaway-db";

// The ledger lives outside "public", so Prisma's drift check never sees it.
const LEDGER_SETUP = `
  create schema if not exists migrate_safe;
  create table if not exists migrate_safe.applied (
    name text primary key,
    checksum text not null,
    applied_at timestamptz not null default now()
  )`;
// Any fixed number: makes two runners on the same database wait for each other.
const LOCK_KEY = 74_130_291;
const TRANSACTION_CONTROL = new Set(["BEGIN", "COMMIT", "ROLLBACK", "END", "ABORT", "START", "SAVEPOINT", "RELEASE"]);

export type ApplyResult = { status: "applied" | "already-applied"; rowCounts: Record<string, number> };
export type CheckReport = { ok: true; steps: string[]; findings: Finding[] };

/** Statements Postgres cannot run inside our transaction, or that would end it early. */
function refuseTransactionControl(m: Migration): void {
  for (const s of splitStatements(m.sql)) {
    if (TRANSACTION_CONTROL.has(s.firstWord) || /^PREPARE\s+TRANSACTION\b/i.test(s.code)) {
      throw new Error(
        `Migration ${m.name} line ${s.line}: "${s.firstWord}" controls the transaction. ` +
          `Remove it; the runner wraps the whole file in one transaction.`,
      );
    }
    if (/\bCONCURRENTLY\b/i.test(s.code)) {
      throw new Error(
        `Migration ${m.name} line ${s.line}: CONCURRENTLY cannot run inside a transaction. Use a plain CREATE INDEX.`,
      );
    }
  }
}

export async function publicRowCounts(client: Client): Promise<Record<string, number>> {
  const tables = await client.query<{ name: string }>(
    `select tablename as name from pg_tables where schemaname = 'public' order by tablename`,
  );
  const counts: Record<string, number> = {};
  for (const { name } of tables.rows) {
    const res = await client.query<{ n: number }>(
      `select count(*)::int as n from public."${name.replace(/"/g, '""')}"`,
    );
    counts[name] = res.rows[0]?.n ?? 0;
  }
  return counts;
}

/**
 * Runs the NOTES.md verify queries in read-only mode. Must be called inside a transaction:
 * a savepoint switches to read-only for the queries and is rolled back afterwards, so a verify
 * query can never change anything, even in the middle of applying a migration.
 */
export async function runVerifyQueries(client: Client, m: Migration): Promise<void> {
  await client.query("savepoint msafe_verify");
  await client.query("set local transaction_read_only = on");
  for (const query of m.verifyQueries) {
    // Extended protocol: Postgres accepts exactly one statement, so a crafted query cannot COMMIT.
    // pg 8 supports queryMode at runtime; @types/pg does not declare it yet.
    const config = { text: query, rowMode: "array", queryMode: "extended" } as QueryArrayConfig;
    const res = await client.query(config);
    const value = (res.rows[0] as unknown[] | undefined)?.[0];
    if (value !== true) throw new Error(`Migration ${m.name}: verify query did not return true: ${query}`);
  }
  await client.query("rollback to savepoint msafe_verify");
  await client.query("release savepoint msafe_verify");
}

export const LOCK_TIMEOUT = "5s";

export async function applyMigration(client: Client, m: Migration, earlier: Migration[]): Promise<ApplyResult> {
  refuseTransactionControl(m);
  await client.query("begin");
  try {
    // Fail fast instead of queueing behind a long transaction (and blocking other queries behind us).
    await client.query(`set local lock_timeout = '${LOCK_TIMEOUT}'`);
    await client.query(`select pg_advisory_xact_lock(${LOCK_KEY})`);
    await client.query(LEDGER_SETUP);
    const ledgerRows = await client.query<{ name: string; checksum: string }>(
      `select name, checksum from migrate_safe.applied`,
    );
    const ledger = new Map(ledgerRows.rows.map((r) => [r.name, r.checksum]));

    for (const e of earlier) {
      const recorded = ledger.get(e.name);
      if (recorded === undefined) throw new Error(`Earlier migration ${e.name} has not been applied yet.`);
      if (recorded !== e.checksum) {
        throw new Error(`Migration ${e.name} was changed after it was applied (checksum differs).`);
      }
    }
    const recorded = ledger.get(m.name);
    if (recorded !== undefined) {
      if (recorded !== m.checksum) {
        throw new Error(`Migration ${m.name} was changed after it was applied (checksum differs).`);
      }
      await client.query("commit");
      return { status: "already-applied", rowCounts: await publicRowCounts(client) };
    }

    const before = await publicRowCounts(client);
    await client.query(m.sql);
    await client.query(`insert into migrate_safe.applied (name, checksum) values ($1, $2)`, [m.name, m.checksum]);
    await runVerifyQueries(client, m);
    const after = await publicRowCounts(client);
    for (const [table, count] of Object.entries(before)) {
      if (after[table] !== count) {
        throw new Error(
          `Migration ${m.name} changed the row count of ${table} from ${count} to ${after[table] ?? "missing"}.`,
        );
      }
    }
    await client.query("commit");
    return { status: "applied", rowCounts: after };
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  }
}

/**
 * A hash of the public schema: columns, constraints, indexes, enums, views, functions, tables and
 * sequences with their row-level security flags, policies, triggers, table grants, and function
 * bodies and security settings.
 * Not covered: comments, extensions, other schemas, column-level and schema-level grants,
 * default privileges, owners, domains and composite types.
 */
export async function schemaFingerprint(client: Client): Promise<string> {
  const queries = [
    `select table_name, column_name, data_type, udt_name, is_nullable, column_default
       from information_schema.columns where table_schema = 'public' order by 1, 2`,
    `select conrelid::regclass::text as rel, conname, pg_get_constraintdef(oid) as def
       from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`,
    `select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2`,
    `select t.typname, string_agg(e.enumlabel, ',' order by e.enumsortorder) as labels
       from pg_type t join pg_enum e on e.enumtypid = t.oid
       where t.typnamespace = 'public'::regnamespace group by 1 order by 1`,
    `select table_name, view_definition from information_schema.views where table_schema = 'public' order by 1`,
    `select proname, pg_get_function_identity_arguments(oid) as args, prorettype::regtype::text as returns,
            prosrc, prosecdef, provolatile, proconfig
       from pg_proc where pronamespace = 'public'::regnamespace order by 1, 2`,
    `select relname, relkind, relrowsecurity, relforcerowsecurity
       from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'S', 'v', 'm') order by 1`,
    `select c.relname, p.polname, p.polcmd, p.polpermissive,
            pg_get_expr(p.polqual, p.polrelid) as qual, pg_get_expr(p.polwithcheck, p.polrelid) as with_check
       from pg_policy p join pg_class c on c.oid = p.polrelid
       where c.relnamespace = 'public'::regnamespace order by 1, 2`,
    `select c.relname, t.tgname, pg_get_triggerdef(t.oid) as def
       from pg_trigger t join pg_class c on c.oid = t.tgrelid
       where c.relnamespace = 'public'::regnamespace and not t.tgisinternal order by 1, 2`,
    `select table_name, grantee, privilege_type
       from information_schema.role_table_grants where table_schema = 'public' order by 1, 2, 3`,
  ];
  const parts = [];
  for (const q of queries) parts.push((await client.query(q)).rows);
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export async function checkMigration(
  serverUrl: string,
  all: Migration[],
  name: string,
  options: { allowDestructive?: boolean } = {},
): Promise<CheckReport> {
  const index = all.findIndex((m) => m.name === name);
  const m = all[index];
  if (!m) throw new Error(`No migration named ${name}.`);

  const findings = findDestructiveStatements(m.sql);
  if (findings.length > 0 && !options.allowDestructive) {
    const list = findings.map((f) => `${f.kind} at line ${f.line}`).join(", ");
    throw new Error(
      `Migration ${name} contains destructive SQL (${list}). It needs the destructive-approved label, ` +
        `a "Destructive change reason:" line in NOTES.md, and --allow-destructive.`,
    );
  }

  const db = await createThrowawayDatabase(serverUrl);
  const steps: string[] = [];
  try {
    const earlier = all.slice(0, index);
    for (const [i, e] of earlier.entries()) await applyMigration(db.client, e, earlier.slice(0, i));
    steps.push(`replayed ${earlier.length} earlier`);

    const before = await schemaFingerprint(db.client);
    await applyMigration(db.client, m, earlier);
    steps.push("applied");

    await db.client.query("begin");
    try {
      await db.client.query(m.rollbackSql);
      await db.client.query(`delete from migrate_safe.applied where name = $1`, [m.name]);
      await db.client.query("commit");
    } catch (err) {
      await db.client.query("rollback").catch(() => {});
      throw new Error(`rollback.sql for ${name} failed: ${(err as Error).message}`);
    }
    steps.push("rolled back");

    if ((await schemaFingerprint(db.client)) !== before) {
      throw new Error(
        `Rollback did not restore the schema for ${name}: something the migration created is still there, ` +
          `or something extra was removed.`,
      );
    }
    steps.push("schema restored");

    const again = await applyMigration(db.client, m, earlier);
    if (again.status !== "applied") throw new Error(`Re-applying ${name} after rollback did nothing.`);
    steps.push("re-applied");
    return { ok: true, steps, findings };
  } finally {
    await db.drop();
  }
}
