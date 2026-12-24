/**
 * Connects to each configured database URL, asks for the server's version, and prints ok or what went wrong: the
 * error's code, or one of sslFor's own messages. The URLs, hosts, user names and other error messages are never
 * printed, since they can hold the password or name the project. Usage: npm run db:check
 */
import { config } from "dotenv";
import { Client } from "pg";
import { sslFor } from "./lib/db-connection";

config({ path: ".env.local", quiet: true });

const NAMES = ["DATABASE_URL", "DIRECT_URL", "TEST_DATABASE_URL"] as const;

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
      // sslFor's own messages repeat nothing of a URL or certificate, except the name of a setting it refuses. A
      // file error can name a path, so only its code is shown.
      const { code, message } = err as { code?: string; message: string };
      console.log(`${name}: FAILED (${code ? `can't read the certificate file: ${code}` : message})`);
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
