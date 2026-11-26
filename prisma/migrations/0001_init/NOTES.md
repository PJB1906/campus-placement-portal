# 0001_init

## What

Creates the first version of the data model (PLAN.md section 4) plus `cohort_record` (DECISIONS D7):

- 5 enums: `Role`, `CollegeKind`, `DriveStatus`, `ApplicationStatus`, `OfferStatus`.
- 13 tables: `college`, `profile`, `student_detail`, `company`, `recruiter_detail`, `job`, `drive`, `application`, `application_event`, `offer`, `usage_event`, `audit_log`, `cohort_record`.
- 16 foreign keys, unique `(drive_id, student_id)` on `application`, unique `application_id` on `offer`, unique `profile.email` and `profile.auth_user_id`, and an index on every foreign-key column used for lookups.
- 12 hand-written CHECK constraints: positive packages, `min_package <= max_package`, CGPA 0 to 10, graduation year 2000 to 2100, array columns not null, an event must change the status, cohort percentages 0 to 100, cohort salary positive and only when placed.

## Why

Phase 1 needs the schema before the seed pipeline can load anything. The rules that protect report accuracy live in the database, not only in app code.

## Risk

Low. The database is empty and nothing reads from it yet. The migration only creates objects.

## How to roll back

`rollback.sql` drops every table and enum this migration created, **so all data in them is lost**. Run it only against a throwaway database, or against Supabase with explicit owner approval in a PR. `npm run migrate:safe -- 0001_init` tests it automatically on a throwaway local database.

## How it was verified

The verify queries below run inside the apply transaction; if any returns false, the whole migration is rolled back.

```sql
-- verify: select count(*) = 13 from information_schema.tables where table_schema = 'public' and table_name in ('college', 'profile', 'student_detail', 'company', 'recruiter_detail', 'job', 'drive', 'application', 'application_event', 'offer', 'usage_event', 'audit_log', 'cohort_record')
-- verify: select count(*) = 5 from pg_type where typnamespace = 'public'::regnamespace and typtype = 'e' and typname in ('Role', 'CollegeKind', 'DriveStatus', 'ApplicationStatus', 'OfferStatus')
-- verify: select count(*) = 16 from pg_constraint where connamespace = 'public'::regnamespace and contype = 'f'
-- verify: select count(*) = 12 from pg_constraint where connamespace = 'public'::regnamespace and contype = 'c'
-- verify: select count(*) = 1 from pg_indexes where schemaname = 'public' and indexname = 'application_drive_id_student_id_key'
-- verify: select count(*) = 1 from pg_indexes where schemaname = 'public' and indexname = 'offer_application_id_key'
```

Results (2026-11-26, local Docker Postgres 17.12):

- `npm run migrate:safe -- 0001_init` on a throwaway database: applied, then `rollback.sql` ran, then the schema fingerprint (columns, constraints, indexes, enums, views, functions in `public`) matched the empty starting schema, then re-applied cleanly. **Rollback tested: passed.**
- Applied to the local test database with `--apply`: all 6 verify queries passed inside the transaction and again after commit. A second `--apply` reported `already-applied`.
- `tests/integration/schema-drift.test.ts`: `prisma migrate diff` finds no difference between this migration and `schema.prisma`.
- `tests/integration/constraints.test.ts`: each CHECK, unique and foreign-key rule rejects a bad row.
- Not yet applied to Supabase. A dry run against it (`--target dev`, read-only) shows no tables and no applied migrations.
