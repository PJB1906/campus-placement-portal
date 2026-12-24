# 0007_verified_by_values

## What

`benchmark_figure.verified_by` says how a figure was checked. Its values are now `extraction` (two
independent extractions gave the same value; where the second one added a note, a separate machine check
against the PDF confirmed it) and `human` (a person checked it).

- The check constraint `benchmark_figure_verified_by_values` is replaced by one that allows these two.
- Every row that isn't `human` becomes `extraction`. The old constraint allowed one other value, so
  this renames exactly that one.

## Why

The new word says what was done. The owner approved it with the Phase 9 plan, 2026-12-24 (D24).

Destructive change reason: a check constraint is dropped and replaced in the same transaction. No row,
column, figure or source is removed or changed; only the label in `verified_by` is renamed. It is done in one step, not first adding
and later removing (PLAN.md section 5), because nothing in the app depends on the old label and both
changes fit in one short transaction.

## Risk

Low. The table is locked for a moment (45 rows on Supabase); the safe runner's 5-second `lock_timeout`
makes it fail instead of queueing. The app reads the column only to ask whether every figure of an
institute is `human`, so it works before and after. The seed must match the database: after this
migration, the seed of an older version would be refused by the constraint (nothing is written).

Before and after applying to Supabase, this should return the same counts under the old and new label:
`select verified_by, count(*) from benchmark_figure group by 1;`

## How to apply

After the merge, and after 0006. `npm run seed` refuses destructive migrations, so a local database needs
this too (leave out `--target dev`) before the next seed:
`npm run migrate:safe -- 0007_verified_by_values --target dev --apply --allow-destructive`

## How to roll back

`rollback.sql`, run as one transaction, restores the old constraint and the old label. No data is lost.
Run it only on a throwaway database, or on Supabase with explicit owner approval, together with
reverting the pull request (the seed would otherwise be refused). Then remove the migration's row from the
runner's own list, or it will count as applied:
`delete from migrate_safe.applied where name = '0007_verified_by_values';`

## How it was verified

```sql
-- verify: select count(*) = 1 from pg_constraint where conrelid = 'public.benchmark_figure'::regclass and conname = 'benchmark_figure_verified_by_values' and convalidated and pg_get_constraintdef(oid) = 'CHECK ((verified_by = ANY (ARRAY[''extraction''::text, ''human''::text])))'
-- verify: select count(*) = 0 from benchmark_figure where verified_by not in ('extraction', 'human')
```

Results (2026-12-24, local Docker Postgres 17):

- `npm run migrate:safe -- 0007_verified_by_values --allow-destructive`: replayed 0001-0006, applied,
  rolled back, schema restored, re-applied. **Rollback tested: passed.**
- `tests/integration/verified-by-values.test.ts`: on a database that already holds figures, only the label
  changes; the old label is refused afterwards; the rollback brings back every row exactly.
- Applied to the local test database, which holds the 45 real figures: 45 rows relabelled, every other
  column identical (compared by checksum), and `npm run seed` afterwards wrote nothing.
- `tests/integration/schema-drift.test.ts`: no difference from `schema.prisma`.
- `rollback.sql` was also run on that database: 45 rows back to the old label, then applied again, with every
  other column identical.
- Not yet applied to Supabase: after merge, with the owner's approval, and after 0006.
