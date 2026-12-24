/**
 * Records the OWNER's spot-check of one NIRF source (DECISIONS D9). Run it only with the owner's
 * own result: it is the step that can unlock a source for loading.
 *
 *   npm run benchmarks:record-spotcheck -- --source nirf-iit-madras-2026 --passed --checked 6 --confirm-flagged
 *   npm run benchmarks:record-spotcheck -- --source nirf-nit-delhi-2024 --failed --checked 5
 *
 * --passed / --failed   the owner's result for this source (exactly one)
 * --checked N           how many figures the owner compared with the PDF (at least 5)
 * --confirm-flagged     the owner also checked every flagged figure of this source and found it right;
 *                       those figures are marked verified_by "human"
 * --delegated           the owner had this check done by a separate machine check; it is recorded as
 *                       "machine check, delegated by owner" and figures are never marked "human"
 * --date YYYY-MM-DD     defaults to today
 */
import { readFileSync, writeFileSync } from "node:fs";
import { recordSpotCheck, validateBenchmarks, validateSpotChecks } from "./lib/benchmarks";
import { assertRepoRoot } from "./lib/local-files";
import { NIRF_FILES } from "./lib/sources";

const FIGURES = "data/benchmarks.json";
const CHECKS = "data/benchmarks.spotcheck.json";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

function main() {
  assertRepoRoot();
  const has = (flag: string) => process.argv.includes(flag);
  const file = NIRF_FILES.find((f) => f.id === arg("--source"));
  if (!file) throw new Error(`--source must be one of ${NIRF_FILES.map((f) => f.id).join(", ")}`);
  if (has("--passed") === has("--failed")) throw new Error("give exactly one of --passed or --failed");
  const checked = Number(arg("--checked"));
  const date = arg("--date") ?? new Date().toISOString().slice(0, 10);

  const pinned = [...NIRF_FILES];
  const figures = validateBenchmarks(JSON.parse(readFileSync(FIGURES, "utf8")), pinned);
  const checks = validateSpotChecks(
    JSON.parse(readFileSync(CHECKS, "utf8")),
    pinned.map((f) => f.sha256),
  );
  const { figures: updated, check } = recordSpotCheck(figures, file.sha256, {
    passed: has("--passed"),
    figuresChecked: checked,
    date,
    confirmFlagged: has("--confirm-flagged"),
    checkedBy: has("--delegated") ? "machine check, delegated by owner" : "owner",
  });
  const others = checks.filter((c) => c.sha256_of_source !== file.sha256);
  writeFileSync(FIGURES, `${JSON.stringify(updated, null, 2)}\n`);
  writeFileSync(CHECKS, `${JSON.stringify([...others, check], null, 2)}\n`);
  const mine = updated.filter((f) => f.sha256_of_source === file.sha256);
  const counts = { extraction: 0, human: 0, unverified: 0 };
  for (const f of mine) counts[f.verified_by ?? "unverified"]++;
  console.log(
    `${file.id}: spot-check ${check.passed ? "PASSED" : "FAILED"} (${check.checked_by}), ${checked} figures checked (${date}).`,
  );
  console.log(
    `  figures: ${counts.extraction} by extraction, ${counts.human} by a person, ${counts.unverified} unverified`,
  );
}

try {
  main();
} catch (err) {
  console.error(`benchmarks:record-spotcheck FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
}
