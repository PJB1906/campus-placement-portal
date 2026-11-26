/**
 * Validates data/benchmarks.json and reports which sources may be loaded under D9: every figure
 * verified, and a current, passed owner spot-check recorded in data/benchmarks.spotcheck.json.
 * Nothing is loaded into the database yet; the seed step that adds the loader must use the same gate.
 *
 *   npm run benchmarks:check
 */
import { readFileSync } from "node:fs";
import { loadableFigures, validateBenchmarks, validateSpotChecks } from "./lib/benchmarks";
import { assertRepoRoot } from "./lib/local-files";
import { NIRF_FILES } from "./lib/sources";

function main() {
  assertRepoRoot();
  const figures = validateBenchmarks(JSON.parse(readFileSync("data/benchmarks.json", "utf8")), [...NIRF_FILES]);
  const spotChecks = validateSpotChecks(
    JSON.parse(readFileSync("data/benchmarks.spotcheck.json", "utf8")),
    NIRF_FILES.map((f) => f.sha256),
  );
  const { load, blocked } = loadableFigures(figures, spotChecks);
  const name = (sha: string) => figures.find((f) => f.sha256_of_source === sha)?.institute ?? sha.slice(0, 12);
  const loadable = [...new Set(load.map((f) => f.sha256_of_source))];
  console.log(`${figures.length} figures valid.`);
  for (const sha of loadable) console.log(`  loadable  ${name(sha)}`);
  for (const b of blocked) console.log(`  blocked   ${name(b.sha256_of_source)}: ${b.reason}`);
}

try {
  main();
} catch (err) {
  console.error(`benchmarks:check FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
}
