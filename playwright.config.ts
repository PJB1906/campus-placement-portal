import { defineConfig, devices } from "@playwright/test";
import { localSupabaseEnv } from "./tests/e2e/local-supabase";

const PORT = 3100;
const supabase = localSupabaseEnv();

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Flows that switch between all three roles take longer than the 30-second default on a busy machine.
  timeout: 60_000,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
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
    },
  },
});
