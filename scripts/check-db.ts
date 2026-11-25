/**
 * Connects to each configured database URL, runs `select 1`, and prints ok or the error code.
 * Never prints the URLs, hosts, user names or error messages, since those can contain
 * the password or project identifiers. Usage: npm run db:check
 */
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { Client } from "pg";

config({ path: ".env.local", quiet: true });

const NAMES = ["DATABASE_URL", "DIRECT_URL", "TEST_DATABASE_URL"] as const;

function sslFor(url: string) {
  const host = new URL(url).hostname;
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return false;
  // Supabase signs its certificates with its own root CA (DB_CA_CERT_PATH); verification stays on.
  const caPath = process.env.DB_CA_CERT_PATH;
  return { rejectUnauthorized: true, ...(caPath ? { ca: readFileSync(caPath, "utf8") } : {}) };
}

async function check(name: string, url: string | undefined): Promise<boolean> {
  if (!url) {
    console.log(`${name}: not set`);
    return false;
  }
  let client: Client | undefined;
  try {
    let ssl: ReturnType<typeof sslFor>;
    try {
      ssl = sslFor(url);
    } catch (err) {
      // new URL() errors carry the full input (password included), so print only a label.
      const code = err instanceof TypeError ? "invalid URL" : ((err as { code?: string }).code ?? "CA file unreadable");
      console.log(`${name}: FAILED (${code})`);
      return false;
    }
    client = new Client({ connectionString: url, ssl });
    await client.connect();
    const res = await client.query<{ version: string }>("select current_setting('server_version') as version");
    console.log(`${name}: ok (Postgres ${res.rows[0]?.version}, TLS ${ssl ? "verified" : "off (local)"})`);
    return true;
  } catch (err) {
    // Only the code: pg/Node messages can include the host, project ref or user name.
    console.log(`${name}: FAILED (${(err as { code?: string }).code ?? "no code"})`);
    return false;
  } finally {
    await client?.end().catch(() => {});
  }
}

async function main() {
  const results = [];
  for (const name of NAMES) results.push(await check(name, process.env[name]));
  process.exitCode = results.every(Boolean) ? 0 : 1;
}

main().catch(() => {
  console.log("check-db: failed unexpectedly (details withheld)");
  process.exitCode = 1;
});
