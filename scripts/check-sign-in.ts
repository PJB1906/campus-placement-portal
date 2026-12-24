/**
 * Checks the sign-in settings of the Supabase project in .env.local: npm run check:sign-in
 * Run it before anonymous sign-ins are turned on. While they are off, no account can be opened by it. If they are on
 * and the CAPTCHA is not, it opens one empty account, and says so by failing. Prints no address and no key.
 */
import { config } from "dotenv";
import { judgeSignIn } from "./lib/sign-in-settings";

config({ path: ".env.local", quiet: true });

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !apikey) throw new Error("Set the two NEXT_PUBLIC_SUPABASE_ values in .env.local first.");
  const ask = (path: string, init: RequestInit = {}) =>
    fetch(`${url}/auth/v1/${path}`, {
      ...init,
      headers: { apikey, "content-type": "application/json" },
      signal: AbortSignal.timeout(20_000),
    });

  const settings: unknown = await (await ask("settings")).json();
  const answer = await ask("signup", {
    method: "POST",
    body: JSON.stringify({ gotrue_meta_security: { captcha_token: "made-up" } }),
  });
  const body: unknown = await answer.json().catch(() => null);

  const results = judgeSignIn(settings, { status: answer.status, body });
  for (const { name, problem } of results)
    console.log(`${problem ? "FAIL" : "ok  "}  ${name}${problem ? `: ${problem}` : ""}`);
  if (results.some((r) => r.problem !== null)) process.exitCode = 1;
}

main().catch((err: unknown) => {
  // A network error can name the project's address, so only its kind is shown.
  const own = err instanceof Error && err.message.startsWith("Set the two");
  console.error(own ? err.message : `check:sign-in failed (${err instanceof Error ? err.name : "unknown error"})`);
  process.exitCode = 1;
});
