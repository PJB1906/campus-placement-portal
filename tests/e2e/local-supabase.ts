/**
 * The e2e tests always run against the LOCAL Supabase stack (`npm run supabase:start`), never the
 * real project in .env.local. Values passed to the test server here take precedence over .env.local.
 * Keys are read from `supabase status` and never printed.
 */
import { execSync } from "node:child_process";
import { isLocalUrl } from "../../scripts/lib/db-connection";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function localSupabaseEnv(): { url: string; publishableKey: string; databaseUrl: string } {
  let url = process.env.E2E_SUPABASE_URL;
  let publishableKey = process.env.E2E_SUPABASE_PUBLISHABLE_KEY;
  let databaseUrl = process.env.E2E_DATABASE_URL;
  if (!url || !publishableKey || !databaseUrl) {
    let output = "";
    try {
      output = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      throw new Error("Local Supabase is not running. Start it with `npm run supabase:start`.");
    }
    const vars = Object.fromEntries(
      output
        .split(/\r?\n/)
        .map((line) => /^([A-Z_]+)="?(.*?)"?$/.exec(line))
        .filter((m): m is RegExpExecArray => m !== null)
        .map((m) => [m[1], m[2]]),
    );
    url = vars.API_URL;
    publishableKey = vars.PUBLISHABLE_KEY ?? vars.ANON_KEY;
    databaseUrl = vars.DB_URL;
    if (!url || !publishableKey || !databaseUrl) {
      throw new Error("`supabase status` did not report an API URL, publishable key and database URL.");
    }
    // Workers re-read the config; reuse the values instead of asking the CLI again.
    process.env.E2E_SUPABASE_URL = url;
    process.env.E2E_SUPABASE_PUBLISHABLE_KEY = publishableKey;
    process.env.E2E_DATABASE_URL = databaseUrl;
  }
  // isLocalUrl also rejects URLs whose ?host= parameter points elsewhere (pg honours it).
  if (!LOCAL_HOSTS.has(new URL(url).hostname) || !isLocalUrl(databaseUrl)) {
    throw new Error("E2E tests must use a local Supabase stack, not a remote project.");
  }
  return { url, publishableKey, databaseUrl };
}
