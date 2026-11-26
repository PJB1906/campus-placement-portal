/**
 * Prepares the database the e2e tests use: the LOCAL Supabase stack's Postgres (the same one its
 * auth service uses, as in production). Applies every migration in prisma/migrations through the
 * safe runner's ledger, skipping those already applied. Refuses any non-local database.
 *   E2E_DATABASE_URL=<local url> npx tsx scripts/e2e-db.ts   (Playwright sets this)
 */
import { Client } from "pg";
import { describeError, isLocalUrl } from "./lib/db-connection";
import { applyMigration } from "./lib/migrate-safe-core";
import { loadMigrations } from "./lib/migrations";

async function main(): Promise<void> {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) throw new Error("E2E_DATABASE_URL is not set.");
  if (!isLocalUrl(url)) throw new Error("The e2e database must be local (the local Supabase stack).");

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const all = loadMigrations("prisma/migrations");
    for (const [i, m] of all.entries()) {
      const result = await applyMigration(client, m, all.slice(0, i));
      console.log(`e2e database: ${m.name} ${result.status}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  console.error(`e2e database setup failed: ${describeError(err)}`);
  process.exit(1);
});
