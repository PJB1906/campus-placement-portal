-- Rollback for 0007_verified_by_values: back to the rule and the value of 0002_benchmark_figure. No data is lost.
-- Run it as ONE transaction (`psql --single-transaction`; the migrate-safe dry run does this). Run only against a
-- throwaway database, or on Supabase with explicit owner approval.
ALTER TABLE "benchmark_figure" DROP CONSTRAINT "benchmark_figure_verified_by_values";
UPDATE "benchmark_figure" SET "verified_by" = 'agent' WHERE "verified_by" = 'extraction';
ALTER TABLE "benchmark_figure" ADD CONSTRAINT "benchmark_figure_verified_by_values"
  CHECK ("verified_by" IN ('agent', 'human'));
