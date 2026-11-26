/**
 * Re-checks the files in data/raw/: approved checksum and size, expected columns, expected row
 * counts. Prints each source's licence. Usage: npm run seed:check
 */
import { existsSync } from "node:fs";
import { assertRepoRoot, hashFile, matchesApproved } from "./lib/local-files";
import { checkRawFile } from "./lib/raw-checks";
import { NIRF_FILES, SOURCES } from "./lib/sources";

async function main() {
  assertRepoRoot();
  let failed = false;
  for (const src of SOURCES) {
    // Checksum first: only approved content is ever parsed.
    let problems: string[];
    let rows: number | null = null;
    if (!existsSync(src.path)) problems = [`file is missing: ${src.path}`];
    else if (!matchesApproved(src, await hashFile(src.path))) {
      problems = ["checksum or size differs from the approved value"];
    } else {
      const result = await checkRawFile(src);
      problems = result.problems;
      rows = result.rows;
    }
    const ok = problems.length === 0;
    console.log(
      `${ok ? "ok  " : "FAIL"} ${src.id}: checksum ${ok ? "ok" : "?"}, ${rows ?? "?"} rows (expected ${src.rows})`,
    );
    for (const p of problems) console.log(`     ${p}`);
    console.log(`     licence: ${src.licence}`);
    failed ||= !ok;
  }
  for (const f of NIRF_FILES) {
    const ok = existsSync(f.path) && (await hashFile(f.path)).sha256 === f.sha256;
    console.log(`${ok ? "ok  " : "FAIL"} ${f.id}: checksum ${ok ? "ok" : "missing or different"}`);
    failed ||= !ok;
  }
  if (failed) console.log("\nSome raw files are missing or wrong. Run `npm run seed:download` (dry run first).");
  process.exitCode = failed ? 1 : 0;
}

main().catch((err: unknown) => {
  console.error(`seed:check FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
});
