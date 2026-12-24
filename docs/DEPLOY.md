# Deploying

The app runs on Vercel and the database and sign-in on Supabase, both on their free plans and both in Mumbai, so each request stays close to its data. Only `main` is deployed (`vercel.json`). Other branches are never put online, so unreviewed code can't reach the live database.

## Settings on the host

Set these in the Vercel project, for **Production** only.

| Name                                   | What it is                                                                                                               | Secret? |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | The Supabase project's address                                                                                           | No      |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The key Supabase makes for browsers. Every table refuses it (D13)                                                        | No      |
| `DATABASE_URL`                         | The database connection, through Supabase's transaction pooler (port 6543)                                               | **Yes** |
| `DB_CA_CERT`                           | Supabase's root certificate, as text. The host has no copy of the file, and the app refuses a connection it can't verify | No      |

The other names in `.env.example` are for a developer's computer: `DIRECT_URL`, `SUPABASE_DB_PASSWORD`, `DB_CA_CERT_PATH` and `TEST_DATABASE_URL`. Don't set them on the host.

## Releasing a change

1. If the change needs a migration, apply it first: `npm run migrate:safe -- <name> --target dev` shows what it would do, and the same command with `--apply` does it. (`dev` is the name of the Supabase project in the scripts. It is the live one.)
2. Merge the pull request once every check is green. Vercel then builds and publishes `main`.
3. Check the site from outside, reading only: `npm run check:live -- https://<address>`.

## Going back

- **A bad release:** in Vercel, open Deployments, choose the last good one and pick "Instant Rollback". Then fix `main`.
- **A bad migration:** each has a tested `rollback.sql`. Running it on the live database is a decision for the owner, because data may already depend on the change.
- **Trouble with the demo only:** turn off anonymous sign-ins in Supabase (Authentication, Sign In / Providers). The public pages stay up.

## Keeping it running

Supabase may pause a free project after a quiet week. It emails the owner about a week before, and a paused project can be resumed from its dashboard.
