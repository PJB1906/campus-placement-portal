# 0008_actor_indexes

## What

Adds a plain index on each of four columns that point at a profile:

- `job_created_by_idx` on `job(created_by)`
- `drive_approved_by_idx` on `drive(approved_by)`
- `application_event_actor_id_idx` on `application_event(actor_id)`
- `audit_log_actor_id_idx` on `audit_log(actor_id)`

## Why

Once a day, demos older than 30 days are deleted (D24). For every deleted profile, the database
looks in these columns for rows that still point at it. Without an index, each look reads the
whole table, so the time grows much faster than the number of demos. The run has a 60-second limit.
These were the only foreign keys without an index.

## Risk

Low. No rows or columns change. Creating the indexes briefly blocks writes to the four tables for
the length of the (short) transaction; reading goes on. It waits at most 5 seconds for each table
(the safe runner's `lock_timeout`), then fails and changes nothing. The live tables are empty,
because the demo isn't open yet; the dry run prints their row counts, so check that first.
Each new row in these tables now also updates one more index, which costs very little.

## How to apply

It needs 0001 to 0007 on the target, and it only adds something, so it is applied before the merge
(`docs/DEPLOY.md`, "Releasing a change"), with the owner's approval.

## How to roll back

`rollback.sql` drops the four indexes. No data is lost; only the daily deletion gets slower again.
Run it only on a throwaway database, or on Supabase with explicit owner approval.
`npm run migrate:safe -- 0008_actor_indexes` tests it on a throwaway database. Dropping an index
briefly blocks reading and writing on its table.

After a rollback by hand, also run
`delete from migrate_safe.applied where name = '0008_actor_indexes';`, or the runner will believe
the indexes are still there. Revert the lines in `schema.prisma` and the foreign key test with it.

## How it was verified

```sql
-- verify: select count(*) = 4 from pg_index join pg_attribute on attrelid = indrelid and attnum = indkey[0] where indisvalid and not indisunique and indnatts = 1 and indpred is null and (indexrelid::regclass::text, indrelid::regclass::text, attname::text) in (('job_created_by_idx', 'job', 'created_by'), ('drive_approved_by_idx', 'drive', 'approved_by'), ('application_event_actor_id_idx', 'application_event', 'actor_id'), ('audit_log_actor_id_idx', 'audit_log', 'actor_id'))
```

Results (2026-12-24, local Docker Postgres 17):

- `npm run migrate:safe -- 0008_actor_indexes`: replayed 0001-0007, applied, rolled back, schema
  restored, re-applied. **Rollback tested: passed.**
- `tests/integration/foreign-key-indexes.test.ts`: every foreign key now has an index that starts
  with its column. Before this migration the test failed and named exactly these four.
- `tests/integration/schema-drift.test.ts`: no difference from `schema.prisma`.
- With one index put on the wrong column on purpose, the verify query fails and the migration is
  refused.
- Deleting made-up old demos, each with 20 rows in the audit log: 7,200 took 40 seconds without the
  indexes and 1.1 with them; 14,400 took 1.9 with them.
- Not yet applied to Supabase dev: that needs the owner's approval.
