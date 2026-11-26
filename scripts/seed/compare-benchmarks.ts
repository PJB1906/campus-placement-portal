/**
 * Compares data/benchmarks.json (first extraction) with data/benchmarks.verify.json (the independent
 * data-verifier extraction). Figures that agree become verified_by "agent"; the rest stay unverified
 * and are flagged. Then prints the owner's spot-check list: every flagged figure plus a random sample
 * of at least 5 agreed figures per source, with page references.
 *
 *   npm run benchmarks:compare
 */
import { randomInt } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { compareExtractions, validateBenchmarks, type BenchmarkFigure, type VerifierFigure } from "./lib/benchmarks";
import { assertRepoRoot } from "./lib/local-files";

const MINE = "data/benchmarks.json";
const THEIRS = "data/benchmarks.verify.json";
const SAMPLE_PER_SOURCE = 5;

const describe = (f: BenchmarkFigure) =>
  `${f.institute}, ${f.programme}, ${f.year}, ${f.metric} = ${f.value} (page ${f.page}, ${f.source_file})`;

function sample<T>(items: T[], n: number): T[] {
  const pool = [...items];
  const picked: T[] = [];
  while (picked.length < n && pool.length > 0) picked.push(...pool.splice(randomInt(pool.length), 1));
  return picked;
}

function main() {
  assertRepoRoot();
  const mine = validateBenchmarks(JSON.parse(readFileSync(MINE, "utf8")));
  const theirs = JSON.parse(readFileSync(THEIRS, "utf8")) as VerifierFigure[];
  const compared = compareExtractions(mine, theirs);
  writeFileSync(MINE, `${JSON.stringify(compared, null, 2)}\n`);

  const flagged = compared.filter((f) => f.verified_by === null);
  console.log(`${compared.length} figures: ${compared.length - flagged.length} agreed, ${flagged.length} flagged.`);
  console.log("\nOwner spot-check list (check each against the PDF page):");
  for (const f of flagged) console.log(`  FLAGGED  ${describe(f)}\n           ${f.flags.join("; ")}`);
  const sources = [...new Set(compared.map((f) => f.sha256_of_source))];
  for (const sha of sources) {
    const agreed = compared.filter((f) => f.sha256_of_source === sha && f.verified_by !== null);
    for (const f of sample(agreed, SAMPLE_PER_SOURCE)) console.log(`  sample   ${describe(f)}`);
  }
}

try {
  main();
} catch (err) {
  console.error(`benchmarks:compare FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
}
