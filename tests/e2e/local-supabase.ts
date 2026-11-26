/**
 * The e2e tests always run against the LOCAL Supabase stack (`npm run supabase:start`), never the
 * real project in .env.local. Values passed to the test server here take precedence over .env.local.
 * Keys are read from `supabase status` and never printed.
 */
import { execSync } from "node:child_process";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function localSupabaseEnv(): { url: string; publishableKey: string } {
  let url = process.env.E2E_SUPABASE_URL;
  let publishableKey = process.env.E2E_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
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
    if (!url || !publishableKey) throw new Error("`supabase status` did not report an API URL and publishable key.");
    // Workers re-read the config; reuse the values instead of asking the CLI again.
    process.env.E2E_SUPABASE_URL = url;
    process.env.E2E_SUPABASE_PUBLISHABLE_KEY = publishableKey;
  }
  if (!LOCAL_HOSTS.has(new URL(url).hostname)) {
    throw new Error("E2E tests must use a local Supabase stack, not a remote project.");
  }
  return { url, publishableKey };
}
