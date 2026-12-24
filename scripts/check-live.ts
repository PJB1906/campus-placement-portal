/**
 * Checks the live site from outside, reading only: npm run check:live -- https://<address>
 * Prints one line per check and exits with 1 if any of them fails.
 */
import { readFileSync } from "node:fs";
import { checkLive, liveAddress } from "./lib/live-checks";

async function main(): Promise<void> {
  const site = liveAddress(process.argv[2] ?? "");
  // The live database holds every figure in this file.
  const figures = (JSON.parse(readFileSync("data/benchmarks.json", "utf8")) as unknown[]).length;
  const results = await checkLive(site, figures);
  for (const { name, problem } of results)
    console.log(`${problem ? "FAIL" : "ok  "}  ${name}${problem ? `: ${problem}` : ""}`);
  const failed = results.filter((r) => r.problem !== null).length;
  console.log(
    failed === 0 ? `All ${results.length} checks passed for ${site}.` : `${failed} of ${results.length} checks failed.`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "check:live failed");
  process.exitCode = 1;
});
