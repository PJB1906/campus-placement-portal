// Takes the README's screenshots: `npm run screenshots`. Same local stack and build as the e2e tests, but these are
// not tests, so they live outside tests/e2e and never run in CI.
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "scripts/screenshots",
  projects: base.projects?.filter((project) => project.name !== "tablet"),
});
