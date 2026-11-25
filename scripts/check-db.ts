/**
 * Connects to each configured database URL, runs `select 1`, and prints ok or the error code.
 * Never prints the URLs themselves. Usage: npx tsx scripts/check-db.ts
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { Client } from "pg";

config({ path: ".env.local", quiet: true });

const NAMES = ["DATABASE_URL", "DIRECT_URL", "TEST_DATABASE_URL"] as const;

async function check(name: string, url: string | undefined): Promise<boolean> {
  if (!url) {
    console.log(`${name}: not set`);
    return false;
  }
  const host = new URL(url).hostname;
  const local = host === "localhost" || host === "127.0.0.1";
  // Supabase signs its certificates with its own root CA (DB_CA_CERT_PATH); verification stays on.
  const caPath = process.env.DB_CA_CERT_PATH;
  const ssl = local ? false : { rejectUnauthorized: true, ...(caPath ? { ca: readFileSync(caPath, "utf8") } : {}) };
  const client = new Client({ connectionString: url, ssl });
  try {
    await client.connect();
    const res = await client.query<{ ok: number; version: string }>(
      "select 1 as ok, current_setting('server_version') as version",
    );
    console.log(`${name}: ok (Postgres ${res.rows[0]?.version}, TLS ${local ? "off (local)" : "verified"})`);
    return true;
  } catch (err) {
    const e = err as { code?: string; message?: string };
    console.log(`${name}: FAILED (${e.code ?? "no code"}: ${(e.message ?? "").split("\n")[0]})`);
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

async function main() {
  const results = [];
  for (const name of NAMES) results.push(await check(name, process.env[name]));
  process.exitCode = results.every(Boolean) ? 0 : 1;
}

void main();
