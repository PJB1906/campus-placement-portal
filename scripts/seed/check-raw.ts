/**
 * Re-checks the files in data/raw/: approved checksum and size, expected columns, expected row
 * counts. Prints each source's licence. Usage: npm run seed:check
 */
import { assertRepoRoot, hashFile, matchesApproved } from "./lib/local-files";
import { checkRawFile } from "./lib/raw-checks";
import { SOURCES } from "./lib/sources";

async function main() {
  assertRepoRoot();
  let failed = false;
  for (const src of SOURCES) {
    const result = await checkRawFile(src);
    const problems = [...result.problems];
    if (result.rows !== null && !matchesApproved(src, await hashFile(src.path))) {
      problems.push("checksum or size differs from the approved value");
    }
    const ok = problems.length === 0;
    console.log(
      `${ok ? "ok  " : "FAIL"} ${src.id}: ${result.rows ?? "?"} rows (expected ${src.rows}), checksum ${ok ? "ok" : "?"}`,
    );
    for (const p of problems) console.log(`     ${p}`);
    console.log(`     licence: ${src.licence}`);
    failed ||= !ok;
  }
  if (failed) console.log("\nSome raw files are missing or wrong. Run `npm run seed:download` (dry run first).");
  process.exitCode = failed ? 1 : 0;
}

main().catch((err: unknown) => {
  console.error(`seed:check FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
});
