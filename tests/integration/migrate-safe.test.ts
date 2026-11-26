// The safe migration runner (docs/DECISIONS.md D6, D12).
// Each test uses its own throwaway database on the local Docker / CI Postgres server.
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigration,
  checkMigration,
  runVerifyQueries,
  schemaFingerprint,
} from "../../scripts/lib/migrate-safe-core";
import { loadMigrations, migrationFromParts, parseVerifyQueries } from "../../scripts/lib/migrations";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { freshDatabase, testServerUrl } from "./helpers/db";

const CREATE_WIDGET = migrationFromParts({
  name: "0001_widget",
  sql: `create table widget (id int primary key, label text not null);`,
  rollbackSql: `drop table widget;`,
  notes: "-- verify: select count(*) = 1 from information_schema.tables where table_name = 'widget'",
});

async function tableExists(db: ThrowawayDatabase, table: string): Promise<boolean> {
  const res = await db.client.query(`select to_regclass($1) is not null as present`, [`public.${table}`]);
  return res.rows[0].present as boolean;
}

async function ledgerNames(db: ThrowawayDatabase): Promise<string[]> {
  const exists = await db.client.query(`select to_regclass('migrate_safe.applied') is not null as present`);
  if (!exists.rows[0].present) return [];
  const res = await db.client.query<{ name: string }>(`select name from migrate_safe.applied order by name`);
  return res.rows.map((r) => r.name);
}

describe("parseVerifyQueries and loadMigrations", () => {
  it("reads every `-- verify:` line from NOTES.md, ignoring other text", () => {
    const notes =
      "# Notes\nSome text.\n```sql\n-- verify: select true\n--   verify:   select 1 = 1  \n```\n-- not a verify line";
    expect(parseVerifyQueries(notes)).toEqual(["select true", "select 1 = 1"]);
  });

  it("loads the real migrations in name order with all three files and a checksum", () => {
    const all = loadMigrations("prisma/migrations");
    expect(all.map((m) => m.name)[0]).toBe("0001_init");
    for (const m of all) {
      expect(m.sql.length).toBeGreaterThan(0);
      expect(m.rollbackSql.length).toBeGreaterThan(0);
      expect(m.verifyQueries.length).toBeGreaterThan(0);
      expect(m.checksum).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("refuses a migration folder that is missing rollback.sql or NOTES.md", () => {
    const root = mkdtempSync(join(tmpdir(), "msafe-"));
    try {
      mkdirSync(join(root, "0001_partial"));
      writeFileSync(join(root, "0001_partial", "migration.sql"), "select 1;");
      expect(() => loadMigrations(root)).toThrow(/rollback\.sql/);
      writeFileSync(join(root, "0001_partial", "rollback.sql"), "select 1;");
      expect(() => loadMigrations(root)).toThrow(/NOTES\.md/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("refuses a folder name that is not NNNN_snake_case", () => {
    const root = mkdtempSync(join(tmpdir(), "msafe-"));
    try {
      mkdirSync(join(root, "init"));
      expect(() => loadMigrations(root)).toThrow(/folder name/i);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("applyMigration", () => {
  let db: ThrowawayDatabase;
  beforeEach(async () => {
    db = await freshDatabase();
  });
  afterEach(async () => {
    await db.drop();
  });

  it("applies a migration, records it in the ledger with its checksum, and runs the verify queries", async () => {
    const result = await applyMigration(db.client, CREATE_WIDGET, []);
    expect(result.status).toBe("applied");
    expect(await tableExists(db, "widget")).toBe(true);
    const ledger = await db.client.query(`select name, checksum from migrate_safe.applied`);
    expect(ledger.rows).toEqual([{ name: "0001_widget", checksum: CREATE_WIDGET.checksum }]);
  });

  it("runs each migration with a short lock timeout that ends with its transaction", async () => {
    const checksTimeout = migrationFromParts({
      name: "0001_widget",
      sql: `create table widget (id int primary key);`,
      rollbackSql: `drop table widget;`,
      notes: "-- verify: select current_setting('lock_timeout') = '5s'",
    });
    expect((await applyMigration(db.client, checksTimeout, [])).status).toBe("applied");
    const after = await db.client.query<{ lock_timeout: string }>(`show lock_timeout`);
    expect(after.rows[0]?.lock_timeout).toBe("0");
  });

  it("leaves nothing behind when a statement fails half-way", async () => {
    const broken = migrationFromParts({
      name: "0001_broken",
      sql: `create table half_done (id int primary key);\ninsert into no_such_table values (1);`,
      rollbackSql: `drop table half_done;`,
      notes: "-- verify: select true",
    });
    await expect(applyMigration(db.client, broken, [])).rejects.toThrow(/no_such_table/);
    expect(await tableExists(db, "half_done")).toBe(false);
    expect(await ledgerNames(db)).toEqual([]);
  });

  it("rolls the whole migration back when a verify query fails", async () => {
    const badVerify = migrationFromParts({
      name: "0001_bad_verify",
      sql: `create table verified_later (id int);`,
      rollbackSql: `drop table verified_later;`,
      notes: "-- verify: select count(*) = 99 from information_schema.tables where table_name = 'verified_later'",
    });
    await expect(applyMigration(db.client, badVerify, [])).rejects.toThrow(/verify/i);
    expect(await tableExists(db, "verified_later")).toBe(false);
    expect(await ledgerNames(db)).toEqual([]);
  });

  it("rolls back when a migration changes the row count of an existing table", async () => {
    await applyMigration(db.client, CREATE_WIDGET, []);
    await db.client.query(`insert into widget values (1, 'a'), (2, 'b')`);
    const sneakyDelete = migrationFromParts({
      name: "0002_sneaky",
      sql: `alter table widget add column note text;\ndelete from widget where id = 2;`,
      rollbackSql: `alter table widget drop column note;`,
      notes: "-- verify: select true",
    });
    await expect(applyMigration(db.client, sneakyDelete, [CREATE_WIDGET])).rejects.toThrow(/row count/i);
    const res = await db.client.query(`select count(*)::int as n from widget`);
    expect(res.rows[0].n).toBe(2);
    expect(await ledgerNames(db)).toEqual(["0001_widget"]);
  });

  it("does nothing when the same migration is applied again", async () => {
    await applyMigration(db.client, CREATE_WIDGET, []);
    const again = await applyMigration(db.client, CREATE_WIDGET, []);
    expect(again.status).toBe("already-applied");
  });

  it("refuses a migration whose file changed after it was applied", async () => {
    await applyMigration(db.client, CREATE_WIDGET, []);
    const edited = migrationFromParts({ ...CREATE_WIDGET, sql: `${CREATE_WIDGET.sql}\n-- edited` });
    await expect(applyMigration(db.client, edited, [])).rejects.toThrow(/checksum/i);
  });

  it("refuses to apply a migration before the ones listed as coming earlier", async () => {
    const second = migrationFromParts({
      name: "0002_second",
      sql: `create table second_thing (id int);`,
      rollbackSql: `drop table second_thing;`,
      notes: "-- verify: select true",
    });
    await expect(applyMigration(db.client, second, [CREATE_WIDGET])).rejects.toThrow(/0001_widget/);
    expect(await tableExists(db, "second_thing")).toBe(false);
  });

  it.each([
    "begin;",
    "COMMIT;",
    "rollback;",
    "create index concurrently i on widget (label);",
    "prepare transaction 'x';",
    // A "--" inside a string must not hide the COMMIT that follows it.
    "insert into t values (1); select '--'; commit;",
  ])("refuses SQL that controls transactions itself: %s", async (statement) => {
    const m = migrationFromParts({
      name: "0001_txn",
      sql: `create table t (id int);\n${statement}`,
      rollbackSql: `drop table t;`,
      notes: "-- verify: select true",
    });
    await expect(applyMigration(db.client, m, [])).rejects.toThrow(/transaction|concurrently/i);
    expect(await tableExists(db, "t")).toBe(false);
  });
});

describe("checkMigration (dry run on a throwaway database)", () => {
  it("passes for the real 0001_init: applies, rolls back to the same schema, and re-applies", async () => {
    const all = loadMigrations("prisma/migrations");
    const report = await checkMigration(testServerUrl(), all, "0001_init");
    expect(report.ok).toBe(true);
    expect(report.steps).toEqual(["replayed 0 earlier", "applied", "rolled back", "schema restored", "re-applied"]);
  });

  it("fails when rollback.sql does not restore the previous schema", async () => {
    const leaky = migrationFromParts({
      name: "0002_leaky",
      sql: `create table kept (id int);\ncreate table also_kept (id int);`,
      rollbackSql: `drop table kept;`,
      notes: "-- verify: select true",
    });
    await expect(checkMigration(testServerUrl(), [CREATE_WIDGET, leaky], "0002_leaky")).rejects.toThrow(
      /rollback did not restore/i,
    );
  });

  it("refuses a destructive migration.sql unless allowed", async () => {
    const destructive = migrationFromParts({
      name: "0002_drop",
      sql: `alter table widget drop column label;`,
      rollbackSql: `alter table widget add column label text;`,
      notes: "-- verify: select true",
    });
    await expect(checkMigration(testServerUrl(), [CREATE_WIDGET, destructive], "0002_drop")).rejects.toThrow(
      /destructive/i,
    );
  });

  it("runs a destructive migration when explicitly allowed", async () => {
    const destructive = migrationFromParts({
      name: "0002_drop_label",
      sql: `alter table widget drop column label;`,
      rollbackSql: `alter table widget add column label text not null;`,
      notes: "Destructive change reason: test only.\n-- verify: select true",
    });
    const report = await checkMigration(testServerUrl(), [CREATE_WIDGET, destructive], "0002_drop_label", {
      allowDestructive: true,
    });
    expect(report.steps).toContain("schema restored");
    expect(report.findings.map((f) => f.kind)).toEqual(["ALTER_DROP"]);
  });

  it("drops its throwaway database afterwards, even on failure", async () => {
    const admin = await freshDatabase();
    try {
      const before = await admin.client.query(
        `select count(*)::int as n from pg_database where datname like 'msafe_%'`,
      );
      const broken = migrationFromParts({
        name: "0001_broken",
        sql: `select * from missing_table;`,
        rollbackSql: `select 1;`,
        notes: "-- verify: select true",
      });
      await expect(checkMigration(testServerUrl(), [broken], "0001_broken")).rejects.toThrow();
      const after = await admin.client.query(`select count(*)::int as n from pg_database where datname like 'msafe_%'`);
      expect(after.rows[0].n).toBe(before.rows[0].n);
    } finally {
      await admin.drop();
    }
  });

  it.each([
    ["enabling row-level security", "alter table fp_rls enable row level security"],
    ["adding a policy", "alter table fp_rls enable row level security; create policy p on fp_rls using (true)"],
    [
      "adding a trigger",
      "create function fp_fn() returns trigger language plpgsql as $$ begin return new; end $$; create trigger fp_t before insert on fp_rls for each row execute function fp_fn()",
    ],
    ["adding a sequence", "create sequence fp_seq"],
    ["granting access", "grant select on fp_rls to public"],
    [
      "changing a function body",
      "create function fp_body() returns int language sql as 'select 1'; create or replace function fp_body() returns int language sql as 'select 2'",
    ],
    [
      "making a function security definer",
      "create function fp_sec() returns int language sql as 'select 1'; alter function fp_sec() security definer",
    ],
  ])("fingerprint changes when %s", async (_label, sql) => {
    const db = await freshDatabase();
    try {
      await db.client.query(`create table fp_rls (id int)`);
      const before = await schemaFingerprint(db.client);
      if (sql.includes("fp_body") || sql.includes("fp_sec")) {
        // Compare against the state just after the function was first created.
        const [create, change] = sql.split("; ");
        await db.client.query(create ?? "");
        const created = await schemaFingerprint(db.client);
        await db.client.query(change ?? "");
        expect(await schemaFingerprint(db.client)).not.toBe(created);
      } else {
        await db.client.query(sql);
        expect(await schemaFingerprint(db.client)).not.toBe(before);
      }
    } finally {
      await db.drop();
    }
  });

  it("never runs more than one statement per verify query, even if the text check is bypassed", async () => {
    const db = await freshDatabase();
    try {
      await db.client.query(`create table victim (id int)`);
      // Built by hand to skip parseVerifyQueries, as if a crafted NOTES.md line had slipped through.
      const crafted = {
        ...CREATE_WIDGET,
        name: "0001_crafted",
        verifyQueries: ["select true; commit; drop table victim; select true"],
      };
      await db.client.query("begin");
      await expect(runVerifyQueries(db.client, crafted)).rejects.toThrow();
      await db.client.query("rollback");
      expect(await tableExists(db, "victim")).toBe(true);
    } finally {
      await db.drop();
    }
  });

  it("runs verify queries read-only, even inside the apply transaction", async () => {
    const db = await freshDatabase();
    try {
      // nextval() writes to a sequence; a read-only verify must refuse it and roll everything back.
      const sneaky = migrationFromParts({
        name: "0001_sneaky_verify",
        sql: `create sequence counter;`,
        rollbackSql: `drop sequence counter;`,
        notes: "-- verify: select nextval('counter') > 0",
      });
      await expect(applyMigration(db.client, sneaky, [])).rejects.toThrow(/read-only/i);
      expect(await ledgerNames(db)).toEqual([]);
    } finally {
      await db.drop();
    }
  });

  it("fingerprints the schema so that any added table changes it", async () => {
    const db = await freshDatabase();
    try {
      const empty = await schemaFingerprint(db.client);
      await db.client.query(`create table fp_probe (id int)`);
      expect(await schemaFingerprint(db.client)).not.toBe(empty);
    } finally {
      await db.drop();
    }
  });
});
