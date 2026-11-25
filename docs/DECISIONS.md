# Decisions

Short record of choices that differ from, or settle open points in, the original plan. Newest at the bottom.

## D1. Auth: Supabase Auth

Sessions come from Supabase Auth. The user's role lives in our own `Profile` table and is checked on the server for every route and mutation. The client never decides a role.

## D2. No row-level security

Authorisation is enforced only in server code (one permission helper used by every mutation). RLS was a stretch goal and is out of scope.

## D3. College scope

Two fictional demo colleges carry all simulated jobs, drives, applications and offers. The anonymised Kaggle/OpenML placement cohort is loaded as one cohort, not named as a college. Two or three real institutes appear only on a read-only Benchmarks page with sourced NIRF figures.

## D4. Jobs data

Company names, titles and descriptions come from the LinkedIn Job Postings dataset (OpenML mirror, listed CC BY-SA). Locations are mapped to a fixed list of Indian cities. Packages are generated in INR from the salary distribution of the placement cohort; the dataset's USD salary fields are not used. Every drive, application and offer screen shows a "Simulated drive" label.

## D5. Databases for development and tests

- Supabase (free plan, Mumbai region) is the development database for the running app.
- Integration tests and migration dry-runs use a throwaway Postgres: `docker-compose.yml` locally, a service container in CI. CI needs no Supabase secrets.

## D6. Migration runner

Migrations are plain SQL folders (`migration.sql`, `rollback.sql`, `NOTES.md`) applied by `scripts/migrate-safe.ts` in one explicit transaction, with a ledger table of applied names and checksums. Prisma is used for the client, for generating SQL from the schema, and for drift checks, but not for applying migrations. Reason: each migration must be all-or-nothing and verified, and the runner makes that explicit. (To be confirmed against the Prisma docs when the runner is built.)

## D7. Placement cohort storage

The 215 cohort rows are stored in their own read-only table with the original anonymised fields and no names. They feed the distributions used by the generator and a cohort stats page. No applications or offers are invented for them.

## D8. Dataset sources

- The Hugging Face repository listed as a mirror of the Kaggle "Campus Recruitment" data holds a different dataset (CGPA, internships, projects; about 10,000 rows), so it is not used. OpenML dataset 43307 (215 rows, CC0) is used instead.
- The Mendeley "campus-placement" upload (CC BY 4.0) has the same file name and size profile as the Kaggle original, so it is treated as a copy: used only to cross-check values, never as extra rows.
- Kaggle originals are not used because no Kaggle API token is configured.

## D9. Benchmark figures gate

A benchmark source loads only when every figure from it has been extracted twice independently with matching results, and the owner has recorded a passed spot-check for that source.

## D10. Tool versions

- Prisma is pinned to 7.10.1, the newest stable release. The npm `latest` tag pointed at an 8.0 release candidate when the project was set up.
- `@types/node` is pinned to 24.x to match the Node 24 runtime (Vitest 5 requires it).
- Known audit finding: `npm audit` reports a ReDoS issue in `effect`, pulled in by the Prisma CLI (dev dependency only). The only suggested fix is downgrading Prisma by two majors. Accepted for now because the CLI only reads this repo's own schema and config; revisit when Prisma ships a patched release.

## D11. Phase 0 scaffold details

- Local and CI test databases use Postgres 17, not 16 as first planned, to match the Supabase server's major version (17.x), so migrations are dry-run against the same major version they will run on.
- The `migrate:safe` and `seed` npm scripts are added in Phase 1 (PR 1.1 and PR 1.4) together with the scripts they run, so no command points at a missing file.
- The integration test job runs with `--passWithNoTests` until the first integration test lands in PR 1.1, which removes the flag.
