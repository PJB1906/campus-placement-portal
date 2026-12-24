-- 0007_verified_by_values: a benchmark figure's "verified_by" says how it was checked: 'extraction' (two
-- independent extractions gave the same value) or 'human' (a person checked it). The rule of 0002 allowed exactly two values;
-- the one that isn't 'human' is renamed. No figure changes in any other way.
-- Applied by scripts/migrate-safe.ts inside one transaction; do not add BEGIN/COMMIT here.
-- Owner-approved destructive step (see NOTES.md): the old rule is dropped first, and its replacement
-- is added last.

ALTER TABLE "benchmark_figure" DROP CONSTRAINT "benchmark_figure_verified_by_values";
UPDATE "benchmark_figure" SET "verified_by" = 'extraction' WHERE "verified_by" <> 'human';
ALTER TABLE "benchmark_figure" ADD CONSTRAINT "benchmark_figure_verified_by_values"
  CHECK ("verified_by" IN ('extraction', 'human'));
