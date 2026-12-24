// A second copy of the built app with the CAPTCHA switched on, used by captcha.spec.ts only. Every other test
// uses the shared server, which has no site key and so asks for no check.
// The two NEXT_PUBLIC_ values were fixed when the shared server built the app, for the local stack. They are passed
// again only so that both servers are started alike; the other two are read while it runs.
import { spawn } from "node:child_process";
import { localSupabaseEnv } from "./local-supabase";

/** Starts it on any free port. The shared server has built the app by the time a test runs. */
export async function startServerWithCaptcha(siteKey: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const supabase = localSupabaseEnv();
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "0"], {
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: supabase.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabase.publishableKey,
      DATABASE_URL: supabase.databaseUrl,
      TURNSTILE_SITE_KEY: siteKey,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const ended = new Promise<void>((resolve) => server.once("exit", () => resolve()));
  const stop = () => {
    server.kill();
    return ended;
  };
  const url = await new Promise<string>((resolve, reject) => {
    const tooLong = setTimeout(
      () => reject(new Error("the server with the CAPTCHA didn't start in 30 seconds")),
      30_000,
    );
    server.once("exit", (code) => reject(new Error(`the server with the CAPTCHA stopped with code ${code}`)));
    let output = "";
    server.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      const address = /http:\/\/localhost:\d+/.exec(output)?.[0];
      if (!address || !output.includes("Ready")) return;
      clearTimeout(tooLong);
      resolve(address);
    });
  }).catch(async (err: unknown) => {
    await stop();
    throw err;
  });
  return { url, stop };
}
