# 0003_application_event_seq

## What

Adds `application_event.seq` (`BIGSERIAL`, not null) and an index on `(application_id, seq)`.

## Why

The reconciliation check "status equals the latest event" needs a reliable "latest". Event times
default to the transaction start, so two events written in one transaction have the same time and
the old tie-break (random UUID) picked one at random. `seq` follows insertion order.

## Risk

Low. Adds a column that Postgres fills for existing rows from a new sequence, and an index. Existing
rows (none on any target yet) would be numbered in an arbitrary order.

## How to roll back

`rollback.sql` drops the index and the column. Run only on a throwaway database, or on Supabase
with explicit owner approval. `npm run migrate:safe -- 0003_application_event_seq` tests it.

## How it was verified

```sql
-- verify: select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'application_event' and column_name = 'seq' and is_nullable = 'NO'
-- verify: select count(*) = 1 from pg_indexes where schemaname = 'public' and indexname = 'application_event_application_id_seq_idx'
```

Results (2026-11-26, local Docker Postgres 17.12):

- `npm run seed` on a brand-new database dry-ran this migration (replayed 0001 and 0002, applied, rolled back, schema restored, re-applied), then applied it. **Rollback tested: passed.**
- `tests/integration/reconciliation.test.ts` writes two events in one transaction ten times; the latest-event check never misfires.
- `tests/integration/schema-drift.test.ts`: no difference from `schema.prisma`.
- Not yet applied to Supabase.
