// Takes the pictures of the README and of the home page: `npm run screenshots`. Same local stack and build as the e2e
// tests, but these are not tests, so they live outside tests/e2e and never run in CI.
import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "scripts/screenshots",
  projects: [
    ...(base.projects ?? []).filter((project) => project.name !== "tablet"),
    // Sharp enough for a screen with small pixels, where the home page shows them large.
    {
      name: "home",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
    },
  ],
});
