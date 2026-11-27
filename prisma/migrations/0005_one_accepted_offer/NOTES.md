# 0005_one_accepted_offer

## What

Adds a partial unique index `application_one_accepted_per_student` on `application(student_id)`
for rows whose status is `ACCEPTED`. A student can therefore have at most one accepted
application. An accepted offer always belongs to an accepted application (reconciliation checks
this), so this also means at most one accepted offer.

## Why

Owner decision D18: one accepted offer per student. Accepting an offer (PR 4.3) already checks it
in the app, under the student's profile lock. This index is the database's own backstop (owner
decision D19, option B): it holds even for a future code path, such as a seed script or an officer
tool, that forgets the lock.

The index is on `application`, not `offer`, because the student id is on the application.

## Risk

Low. No rows or columns change. Creating the index briefly blocks writes to `application` for the
length of the (short) transaction; the safe runner's 5-second `lock_timeout` makes it fail instead
of queueing behind a long transaction.

If any student already has two accepted applications, creating the index fails and nothing changes.
No code path could create that until PR 4.3, so no target should have one. Before applying to
Supabase dev, this should return no rows:
`select student_id from application where status = 'ACCEPTED' group by 1 having count(*) > 1;`

`schema.prisma` can't describe a partial index, so the schema has no line for it. Prisma's diff
doesn't report it either: `tests/integration/schema-drift.test.ts` checks that.

## How to roll back

`rollback.sql` drops the index. The rule then lives in the app only. No data is lost. Run it only
on a throwaway database, or on Supabase with explicit owner approval.
`npm run migrate:safe -- 0005_one_accepted_offer` tests it on a throwaway database.

## How it was verified

```sql
-- verify: select count(*) = 1 from pg_indexes where schemaname = 'public' and indexname = 'application_one_accepted_per_student' and indexdef like 'CREATE UNIQUE INDEX%' and indexdef like '%WHERE (status = ''ACCEPTED''::"ApplicationStatus")%'
```

Results (2026-11-27, local Docker Postgres 17):

- `npm run migrate:safe -- 0005_one_accepted_offer`: replayed 0001-0004, applied, rolled back,
  schema restored, re-applied. **Rollback tested: passed.**
- Applied to the local test database with `--apply`; the verify query passed after commit; row
  counts unchanged (4 real colleges, 215 cohort records, 45 benchmark figures).
- `tests/integration/schema-drift.test.ts`: no difference from `schema.prisma`.
- `tests/integration/student-offers.test.ts`: a second accepted application written straight to the
  database is refused (`23505`), and the app turns that into its plain message.
- With the index made non-unique on purpose, the verify query fails and the migration is refused.
- Also applied by `scripts/e2e-db.ts` to the local Supabase stack's database for the e2e tests.
- Applied to Supabase dev on 2026-11-28, at the owner's request: the duplicate check above returned
  no rows, the dry run passed, and `--apply` applied it; the verify query passed after commit.
