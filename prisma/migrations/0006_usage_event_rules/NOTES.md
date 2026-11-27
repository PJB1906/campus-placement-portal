# 0006_usage_event_rules

## What

Adds three check constraints to `usage_event`:

- `usage_event_event_name_check`: `event_name` is one of `page_view`, `apply`, `drive_approved`,
  `offer_accepted`.
- `usage_event_session_hash_check`: `session_hash` is 64 lowercase hex characters (a SHA-256
  digest), so a raw cookie value can't be stored by mistake.
- `usage_event_route_check`: `route` is at most 100 characters.

## Why

Phase 7 starts writing usage events (D22). The app already limits the event name with a Zod list,
stores route patterns instead of real URLs, and stores only the hash of the random usage cookie.
These checks are the database's own backstop for any future code path that forgets.

## Risk

Low. No rows or columns change. Adding a check scans the table under a brief lock; the table has
had no writer before this phase, so it is empty on every target, and the safe runner's 5-second
`lock_timeout` makes it fail instead of queueing. If a row somehow broke a check, the migration
fails and nothing changes. Before applying to Supabase dev, this should return 0:
`select count(*) from usage_event;`

`schema.prisma` can't describe check constraints, so the schema has no line for them.
`tests/integration/schema-drift.test.ts` checks that Prisma's diff doesn't report them.

## How to roll back

`rollback.sql` drops the three checks. The rules then live in the app only. No data is lost. Run
it only on a throwaway database, or on Supabase with explicit owner approval.
`npm run migrate:safe -- 0006_usage_event_rules` tests it on a throwaway database.

## How it was verified

```sql
-- verify: select count(*) = 3 from pg_constraint where conrelid = 'public.usage_event'::regclass and contype = 'c' and conname in ('usage_event_event_name_check', 'usage_event_session_hash_check', 'usage_event_route_check')
```

Results (2026-11-28, local Docker Postgres 17):

- `npm run migrate:safe -- 0006_usage_event_rules`: replayed 0001-0005, applied, rolled back,
  schema restored, re-applied. **Rollback tested: passed.**
- `tests/integration/usage.test.ts`: a wrong event name, a raw cookie value or an upper-case hash in
  `session_hash`, and a route over 100 characters are each refused (`23514`); the four names are
  accepted.
- With the event-name or the hash check removed on purpose, those tests fail.
- `tests/integration/schema-drift.test.ts`: no difference from `schema.prisma`.
- Also applied by `scripts/e2e-db.ts` to the local Supabase stack's database for the e2e tests.
- Not yet applied to Supabase dev: after merge, with the owner's approval. Check first that
  `select count(*) from usage_event;` returns 0.
