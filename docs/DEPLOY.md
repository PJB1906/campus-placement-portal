# Deploying

The app runs on Vercel, and the database and sign-in on Supabase, both on their free plans. The pages and their database queries run in Mumbai, next to the database. Only the proxy (`src/proxy.ts`), which looks at each request first and never touches the database, may run somewhere else.

Only `main` is deployed (`vercel.json`). Some settings outside the code belong to that:

- In Vercel, leave Git Fork Protection on, and set the variables below for **Production** only. Then even a preview that was built by mistake couldn't reach the live database.
- In GitHub, turn on branch protection for `main` once the repo is public. A private repo on the free plan can't have it, and until then a direct push to `main` would go live without waiting for the checks.

Anonymous sign-ins stay off in Supabase until the daily job that deletes old demos has run once on the live site (D15). Until then, the public pages can be online, but nobody can start a demo. Email sign-ups are switched off for good. Supabase has them on by default. They would store real addresses, and stay open even while the demo is closed.

## Settings on the host

Set these in the Vercel project, for Production only.

| Name                                   | What it is                                                                                                                                     | Secret? |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | The Supabase project's address                                                                                                                 | No      |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The key Supabase makes for browsers. Every table refuses it (D13)                                                                              | No      |
| `DATABASE_URL`                         | The database connection, through Supabase's transaction pooler (port 6543)                                                                     | **Yes** |
| `DB_CA_CERT`                           | Supabase's root certificate, as text. The host has no copy of the file, and the app refuses a connection it can't verify                       | No      |
| `TURNSTILE_SITE_KEY`                   | Cloudflare Turnstile's site key. With it set, the login that starts a demo asks for a check first                                              | No      |
| `CRON_SECRET`                          | A long random value (at least 16 characters). Vercel sends it with the daily call that deletes old demos, and every call without it is refused | **Yes** |

The other names in `.env.example` are for a developer's computer: `DIRECT_URL`, `SUPABASE_DB_PASSWORD`, `DB_CA_CERT_PATH` and `TEST_DATABASE_URL`. Don't set them on the host.

## Sign-in settings

A visitor's first login opens an anonymous Supabase account. These settings are made by hand, once, by the owner.

1. **Cloudflare, Turnstile:** add a widget for the site's address, in "Managed" mode. It gives two keys.
2. **Supabase, Authentication:** turn on CAPTCHA protection, choose Turnstile, paste the **secret** key and save. Supabase is the only place that key goes. Then turn the Email provider off, and leave every other provider off.
3. **On a developer's computer:** run `npm run check:sign-in`. It sends a made-up token, and passes only if Supabase refuses it. Don't go on until it passes: with the CAPTCHA off, the check would still show on the page but stop nobody. It can't tell whether the secret is the right one. The first real demo shows that: with a wrong secret, every visitor is refused.
4. **Vercel:** set `TURNSTILE_SITE_KEY` to the **site** key and deploy again. Without it nobody can start a demo, because Supabase refuses a sign-in that has no token.
5. **Supabase, last, and only once the daily job that deletes old demos has run (see below):** raise the rate limit for anonymous sign-ins from 30 to 100 an hour, and turn anonymous sign-ins on. All visitors share that limit, because Supabase sees this site's server and not each visitor.

The CAPTCHA setting covers every copy of the app that uses this Supabase project. Don't switch it off to work on a developer's computer; use the local stack there.

## Deleting old demos

Once a day, some time between 1:30 and 2:30 am in India, Vercel calls `/cron/cleanup` (`vercel.json`). It deletes for good:

- every demo whose anonymous account is more than 30 days old: its records and the account;
- records whose account is already gone;
- usage events more than 60 days old.

Real colleges and their figures have no owner, so they can't match. It is all or nothing: if a step fails, nothing is deleted. It is tried twice more at once, and then by the next day's call.

- **To see that it works:** in Supabase's SQL editor, run `select count(*) from auth.users where is_anonymous and created_at < now() - interval '32 days';`. Anything but 0 means that it hasn't been running. For the first month it is always 0, because no demo is old enough yet: until then, run it by hand as below.
- **To run it now:** in Vercel, open Settings, Cron Jobs, and choose Run. Then look in the project's logs for `old demos deleted`, with three counts. `cleanup failed` means that nothing was deleted. Look straight away: the free plan keeps logs for only an hour.
- **If that call answers 401:** `CRON_SECRET` is missing, shorter than 16 characters, or was set after the last deployment. A new value counts only after deploying again. Other 401s are harmless: they come from `npm run check:live` and from strangers.
- **To stop it:** choose Disable Cron Jobs in the same place. Then turn anonymous sign-ins off too, because the site promises the deletion.

## Releasing a change

1. Wait until every check on the pull request is green.
2. If it brings a migration, apply it now, before merging. `npm run migrate:safe -- <name> --target dev` shows what it would do, and adding `--apply` does it. (`dev` is the scripts' name for the Supabase project. It is the live one.) From then on, the migration's files must not change. One that removes or rewrites something is different: its pull request needs the `destructive-approved` label, and it is applied after the merge, with `--allow-destructive` as well.
3. Merge. Vercel then builds and publishes `main`.
4. Check the site from outside, reading only: `npm run check:live -- https://<address>`.

## Going back

- **A bad release:** use Instant Rollback in Vercel. The free plan can go back only one release; for anything older, revert the change on `main` instead. After a rollback, Vercel stops publishing `main` by itself. So once `main` is fixed, open its newest deployment and choose "Promote to Production". From then on, merges are published again.
- **A bad migration:** each has a tested `rollback.sql`. Running it on the live database is a decision for the owner, because data may already depend on the change.
- **Trouble with the demo only:** turn off anonymous sign-ins in Supabase (Authentication, Sign In / Providers). The public pages stay up.

## Keeping it running

Supabase may pause a free project after a quiet week. It emails the owner about a week before, and a paused project can be resumed from its dashboard.
