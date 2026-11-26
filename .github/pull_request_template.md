## What changed

## Why

## How to roll back

## How it was verified

<!-- Commands run and their result. Say plainly if a check was skipped or not run. -->

## Risks

## Checklist

- [ ] No secrets, `.env*` files (other than `.env.example`) or `data/raw/` content in the diff
- [ ] No real personal data in code, tests, fixtures, screenshots or docs (emails on `@example.test` only)
- [ ] Every new mutation checks authorisation on the server and validates input with Zod
- [ ] Migrations (if any) are additive and have `migration.sql`, `rollback.sql` and `NOTES.md`
