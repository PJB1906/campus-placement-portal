import { defineConfig, devices } from "@playwright/test";
import { localSupabaseEnv } from "./tests/e2e/local-supabase";

const PORT = 3100;
const supabase = localSupabaseEnv();

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // A test that passes only on its second try is flaky. On a pull request GitHub marks its line and the run
  // still passes; on main it fails the run, so it gets fixed rather than forgotten.
  failOnFlakyTests: process.env.GITHUB_REF === "refs/heads/main",
  // In CI, stop after 10 failed tests. When nearly everything is broken, the run then ends by itself and
  // writes its report, instead of being cut off by the time limit of its CI step.
  maxFailures: process.env.CI ? 10 : undefined,
  // One at a time in CI: its machine has two cores and also runs the app and its database.
  workers: process.env.CI ? 1 : undefined,
  // Flows that switch between all three roles take longer than the 30-second default on a busy machine.
  timeout: 60_000,
  // Twice the default: on a busy machine an answer from the server can take more than 5 seconds.
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Kept only for a try that failed, including a first try whose second one passed.
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // As for a visitor whose device asks for less motion, so a test never measures something that is still moving.
    // tests/e2e/motion.spec.ts turns motion on again.
    contextOptions: { reducedMotion: "reduce" },
  },
  // Phone, tablet and laptop widths.
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"] } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 } } },
    { name: "laptop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } } },
  ],
  webServer: {
    // Migrations first (local database only), then a production build.
    command: `npx tsx scripts/e2e-db.ts && npm run build && npm run start -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Always start our own server: a server already on this port may point at the real project.
    reuseExistingServer: false,
    timeout: 240_000,
    // Point the app at the local Supabase stack; these override .env.local (the real project).
    env: {
      NEXT_PUBLIC_SUPABASE_URL: supabase.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: supabase.publishableKey,
      DATABASE_URL: supabase.databaseUrl,
      E2E_DATABASE_URL: supabase.databaseUrl,
      // Off, even if .env.local sets it: the tests never contact Cloudflare.
      TURNSTILE_SITE_KEY: "",
    },
  },
});
