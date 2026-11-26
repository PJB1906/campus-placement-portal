# 0002_benchmark_figure

## What

- New enum `BenchmarkMetric` (`GRADUATING`, `PLACED`, `MEDIAN_SALARY_INR`).
- New table `benchmark_figure`: one row per NIRF figure (college, programme, graduating year, metric, value, NIRF edition), keeping its source URL, source file sha256, page, table and how it was verified. Unique per (college, programme, year, metric, edition).
- 9 CHECK constraints: value 0 or more, page 1 or more, year like `2024-25` with consecutive years, programme and table reference not blank, edition 2016 to 2100, https source, 64-hex checksum, verified_by `agent` or `human`.
- Row-level security on, with no policies (D13).
- Unique index on `college (name, kind)`, so the loaders can find-or-create colleges and running them twice creates no duplicates.

## Why

D14: the database holds only real, sourced data. The NIRF figures need a table, and the loaders need to be safe to re-run.

## Risk

Low. Only creates objects. If two colleges with the same name and kind already existed, creating the unique index would fail and the whole transaction would roll back, leaving nothing applied. Before applying to Supabase, the dry run shows its row counts (college is empty there).

## How to roll back

`rollback.sql` drops the table, the enum and the index; all benchmark rows are lost. Run only on a throwaway database, or on Supabase with explicit owner approval. `npm run migrate:safe -- 0002_benchmark_figure` tests it automatically.

## How it was verified

```sql
-- verify: select count(*) = 1 from information_schema.tables where table_schema = 'public' and table_name = 'benchmark_figure'
-- verify: select count(*) = 1 from pg_type where typnamespace = 'public'::regnamespace and typtype = 'e' and typname = 'BenchmarkMetric'
-- verify: select count(*) = 9 from pg_constraint where connamespace = 'public'::regnamespace and contype = 'c' and conname in ('benchmark_figure_value_nonnegative', 'benchmark_figure_page_positive', 'benchmark_figure_year_format', 'benchmark_figure_programme_not_blank', 'benchmark_figure_table_ref_not_blank', 'benchmark_figure_nirf_year_range', 'benchmark_figure_source_https', 'benchmark_figure_sha256_format', 'benchmark_figure_verified_by_values')
-- verify: select count(*) = 1 from pg_constraint where connamespace = 'public'::regnamespace and contype = 'f' and conname = 'benchmark_figure_college_id_fkey'
-- verify: select count(*) = 2 from pg_indexes where schemaname = 'public' and indexname in ('benchmark_figure_college_id_programme_year_metric_nirf_year_key', 'college_name_kind_key')
-- verify: select relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname = 'benchmark_figure'
```

Results (2026-11-26, local Docker Postgres 17.12):

- `npm run migrate:safe -- 0002_benchmark_figure`: replayed 0001, applied, rolled back, schema fingerprint restored, re-applied. **Rollback tested: passed.**
- `npm run seed` on a brand-new local database applied 0001 and 0002 (each dry-run first), loaded 215 cohort records and 45 benchmark figures under 4 colleges, and reconciliation found no problems. A second run changed nothing.
- `tests/integration/schema-drift.test.ts`: no difference between the migrations and `schema.prisma`.
- `tests/integration/constraints.test.ts`: each CHECK and both unique keys reject a bad row.
- Not yet applied to Supabase.
