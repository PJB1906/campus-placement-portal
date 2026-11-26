# 0004_demo_worlds

## What

- `profile`: the unique index on `auth_user_id` is replaced by one on `(auth_user_id, role)`, so one
  visitor can hold one student, one recruiter and one officer profile. `email` becomes optional
  (existing emails stay unique).
- `college` and `company`: new optional `owner_auth_user_id` column (indexed): the visitor whose
  private demo world the row belongs to.
- `college`: the unique index on `(name, kind)` is replaced by one on `(name, kind,
owner_auth_user_id)` with `NULLS NOT DISTINCT`, so two visitors may each have a "Sunrise College"
  while the real colleges (no owner) stay unique exactly as before.
- `college`: a check constraint `college_owner_matches_kind`: demo colleges always have an owner,
  real colleges (dataset cohort, NIRF benchmarks) never do.

## Why

Owner decisions D15 (anonymous demo visitors, no email) and D16 (a private demo world per visitor,
with a role switcher). Without this a visitor trying the demo alone would see an empty app, or
would see other visitors' colleges and names.

Destructive change reason: owner-approved (option B, 2026-11-27). Two unique indexes are dropped and
immediately replaced by narrower ones, and a NOT NULL rule is relaxed. No row, column or table is
removed; the real colleges keep their old uniqueness through NULLS NOT DISTINCT.

## Risk

Low for data: every existing row satisfies the new rules (on Supabase dev today: 0 profiles, 0
companies, 4 real colleges with no owner). The check constraint is validated when added, so the
migration fails cleanly if any `DEMO` college exists without an owner.

The app must now scope every query by the visitor's world (D16); that is enforced in code and by
the integration tests, not by this migration.

## How to roll back

`rollback.sql` restores the old indexes and rules and drops the new columns. It only succeeds while
no data breaks the old rules (a visitor with several profiles, a profile without an email, or
duplicate demo college names across worlds). Removing such demo data is a separate step that needs
the owner's approval. `npm run migrate:safe -- 0004_demo_worlds` tests the rollback on a throwaway
database.

## How it was verified

```sql
-- verify: select count(*) = 1 from pg_indexes where schemaname = 'public' and indexname = 'profile_auth_user_id_role_key'
-- verify: select count(*) = 0 from pg_indexes where schemaname = 'public' and indexname in ('profile_auth_user_id_key', 'college_name_kind_key')
-- verify: select count(*) = 1 from pg_indexes where schemaname = 'public' and indexname = 'college_name_kind_owner_auth_user_id_key' and indexdef like '%NULLS NOT DISTINCT%'
-- verify: select count(*) = 1 from information_schema.columns where table_schema = 'public' and table_name = 'profile' and column_name = 'email' and is_nullable = 'YES'
-- verify: select count(*) = 2 from information_schema.columns where table_schema = 'public' and table_name in ('college', 'company') and column_name = 'owner_auth_user_id'
-- verify: select count(*) = 1 from pg_constraint where conname = 'college_owner_matches_kind' and convalidated
```

Results (2026-11-27, local Docker Postgres 17):

- `npm run migrate:safe -- 0004_demo_worlds --allow-destructive`: replayed 0001-0003, applied,
  rolled back, schema restored, re-applied. **Rollback tested: passed.**
- Applied to the local test database with `--apply --allow-destructive`; all 6 verify queries
  passed; row counts unchanged (4 real colleges, 215 cohort records, 45 benchmark figures).
- `npm run seed` afterwards: the college upsert uses the new index; nothing duplicated;
  reconciliation clean.
- `tests/integration/schema-drift.test.ts`: no difference from `schema.prisma`.
- `tests/integration/demo-world.test.ts` and `constraints.test.ts`: the check constraint, the
  per-role uniqueness and the per-world college names behave as described.
- Also applied by `scripts/e2e-db.ts` to the local Supabase stack's database for the e2e tests.
- Not yet applied to Supabase dev: after merge, with the owner's approval.
