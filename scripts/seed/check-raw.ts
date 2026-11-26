/**
 * Re-checks the files in data/raw/ (present, expected columns, expected row counts) and prints
 * each source's licence. Usage: npm run seed:check
 */
import { checkRawFile } from "./lib/raw-checks";
import { SOURCES } from "./lib/sources";

async function main() {
  let failed = false;
  for (const src of SOURCES) {
    const result = await checkRawFile({ ...src, format: src.kind === "openml" ? "arff" : "csv" });
    console.log(`${result.ok ? "ok  " : "FAIL"} ${src.id}: ${result.rows ?? "?"} rows (expected ${src.rows})`);
    for (const p of result.problems) console.log(`     ${p}`);
    console.log(`     licence: ${src.licence}`);
    failed ||= !result.ok;
  }
  if (failed) console.log("\nSome raw files are missing or wrong. Run `npm run seed:download` (dry run first).");
  process.exitCode = failed ? 1 : 0;
}

main().catch((err: unknown) => {
  console.error(`seed:check FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
});
