/**
 * Starts the app for development against the local Supabase stack, so that no .env.local is needed:
 *
 *   npm run supabase:start   # once; needs Docker
 *   npm run dev:local
 *
 * It applies any missing migration to the local database, adds made-up benchmark figures, and starts `next dev`.
 * The values set here win over .env.local, so this never touches the live project. `localSupabaseEnv` refuses any
 * address that isn't local, and it must stay first: `next dev` itself would accept any database.
 */
import { spawnSync } from "node:child_process";
import { localSupabaseEnv } from "../tests/e2e/local-supabase";

function run(file: string, args: string[], env: NodeJS.ProcessEnv): number {
  return spawnSync(process.execPath, [file, ...args], { stdio: "inherit", env }).status ?? 1;
}

try {
  const { url, publishableKey, databaseUrl } = localSupabaseEnv();
  const env = {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: url,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
    DATABASE_URL: databaseUrl,
    E2E_DATABASE_URL: databaseUrl,
    // Off, even if .env.local sets it: the local stack doesn't check tokens.
    TURNSTILE_SITE_KEY: "",
  };
  process.exitCode =
    run("node_modules/tsx/dist/cli.mjs", ["scripts/e2e-db.ts"], env) ||
    run("node_modules/next/dist/bin/next", ["dev"], env);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
