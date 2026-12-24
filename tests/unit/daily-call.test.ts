// The host calls whatever address vercel.json names, and says nothing if it doesn't exist (Phase 9, PR 9.3).
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("asks the host to call the cleanup once a day, at an address that exists", () => {
  const { crons } = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
  expect(crons).toHaveLength(1);
  expect(crons[0]!.path).toBe("/cron/cleanup");
  expect(existsSync(`src/app${crons[0]!.path}/route.ts`)).toBe(true);
  // A fixed minute and hour, every day: the free plan allows no more than one call a day.
  expect(crons[0]!.schedule).toMatch(/^\d+ \d+ \* \* \*$/);
});
