# Decisions

Short record of choices that differ from, or settle open points in, the original plan. Newest at the bottom.

## D1. Auth: Supabase Auth

Sessions come from Supabase Auth. The user's role lives in our own `Profile` table and is checked on the server for every route and mutation. The client never decides a role.

## D2. No row-level security

Authorisation is enforced only in server code (one permission helper used by every mutation). RLS was a stretch goal and is out of scope.

## D3. College scope (fictional demo colleges superseded by D14)

Two fictional demo colleges carry all simulated jobs, drives, applications and offers. The anonymised Kaggle/OpenML placement cohort is loaded as one cohort, not named as a college. Two or three real institutes appear only on a read-only Benchmarks page with sourced NIRF figures.

## D4. Jobs data (superseded by D14: no LinkedIn data is used)

Company names, job titles, skills and descriptions (with contact details removed) come from the LinkedIn Job Postings dataset (OpenML mirror, listed CC BY-SA). Locations are mapped to a fixed list of Indian cities. Packages are generated in INR from the salary distribution of the placement cohort; the dataset's USD salary fields are not used. Every drive, application and offer screen shows a "Simulated drive" label.

## D5. Databases for development and tests

- Supabase (free plan, Mumbai region) is the development database for the running app.
- Integration tests and migration dry-runs use a throwaway Postgres: `docker-compose.yml` locally, a service container in CI. CI needs no Supabase secrets.

## D6. Migration runner

Migrations are plain SQL folders (`migration.sql`, `rollback.sql`, `NOTES.md`) applied by `scripts/migrate-safe.ts` in one explicit transaction, with a ledger table of applied names and checksums. Prisma is used for the client, for generating SQL from the schema, and for drift checks, but not for applying migrations. Reason: each migration must be all-or-nothing and verified, and the runner makes that explicit. Confirmed against the Prisma 7 docs (patching and hot-fixing guide): a failed `prisma migrate deploy` can leave a migration partly applied, and recovery is manual with `prisma migrate resolve`.

## D7. Placement cohort storage (the generator it mentions was dropped by D14)

The 215 cohort rows are stored in their own read-only table with the original anonymised fields and no names. They feed the distributions used by the generator and a cohort stats page. No applications or offers are invented for them.

## D8. Dataset sources

- The Hugging Face repository listed as a mirror of the Kaggle "Campus Recruitment" data holds a different dataset (CGPA, internships, projects; about 10,000 rows), so it is not used. OpenML dataset 43307 (215 rows, CC0) is used instead.
- The Mendeley "campus-placement" upload (CC BY 4.0) has the same file name and size profile as the Kaggle original, so it is treated as a copy: used only to cross-check values, never as extra rows.
- Kaggle originals are not used because no Kaggle API token is configured.
- The download checked this on 2026-11-26: the Mendeley file matched OpenML 43307 on all 215 rows, with no differences.
- Mendeley's download link redirects to its file storage on Amazon S3; the owner approved that one host (2026-11-26) as a redirect target for the Mendeley file only. The file must still match Mendeley's published sha256.
- NIRF files are downloaded with the benchmark extraction (PR 1.3), not with the datasets (PR 1.2), to keep each change small.

## D9. Benchmark figures gate

A benchmark source loads only when every figure from it has been extracted twice independently with matching results, and the owner has recorded a passed spot-check for that source.

- Figures where the two extractions agree but the second one added a note (for example a spelling slip in the amount in words, or a table row continued on the next page) stay unverified until the owner checks them; the owner's check marks them `human`.
- A recorded spot-check stores a fingerprint of that source's figures. Changing any figure afterwards blocks the source until it is checked again. A failed spot-check sends every figure of that source back to unverified.
- Figures are labelled by NIRF category ("UG 4-year", "PG 2-year"), not by degree name. IIT Madras's UG 5-year and PG 3-year tables are not used.
- 2026-11-26: the owner delegated the spot-check. It was done as a separate machine check of all 45 figures against the PDFs (tables matched to programmes by structure, not by the earlier extractions) and recorded as a delegated check. Under a delegated check no figure is marked `human`; the 4 held figures carry a note instead. This is three agreeing machine readings, not a human check, and must not be described as human-verified.
- Nothing is loaded into the database by PR 1.3; the seed step adds the table and loader, using the same checks.

## D10. Tool versions

- Prisma is pinned to 7.10.1, the newest stable release. The npm `latest` tag pointed at an 8.0 release candidate when the project was set up.
- `@types/node` is pinned to 24.x to match the Node 24 runtime (Vitest 5 requires it).
- Known audit finding: `npm audit` reports a ReDoS issue in `effect`, pulled in by the Prisma CLI (dev dependency only). The only suggested fix is downgrading Prisma by two majors. Accepted for now because the CLI only reads this repo's own schema and config; revisit when Prisma ships a patched release.

## D11. Phase 0 scaffold details

- Local and CI test databases use Postgres 17, not 16 as first planned, to match the Supabase server's major version (17.x), so migrations are dry-run against the same major version they will run on.
- The `migrate:safe` and `seed` npm scripts are added in Phase 1 (PR 1.1 and PR 1.4) together with the scripts they run, so no command points at a missing file.
- The integration test job runs with `--passWithNoTests` until the first integration test lands in PR 1.1, which removes the flag.

## D12. Schema and migration runner details (Phase 1, PR 1.1)

- Postgres tables and columns are snake_case (`@@map` / `@map` in `schema.prisma`) so report and reconciliation SQL is readable. Primary keys are UUIDs generated by the database (`gen_random_uuid()`), so raw SQL inserts work too.
- Small additions to the planned data model: `Profile.auth_user_id` is nullable because seeded demo people never sign in; `Company.industry` is nullable because not every source posting lists one; `cohort_record` follows D7.
- Packages are stored as `numeric(12,2)` INR per year; CGPA as `numeric(4,2)`.
- CHECK constraints are added by hand at the end of `migration.sql`. Prisma ignores CHECK constraints, so they don't appear as drift. Array columns use `CHECK (... IS NOT NULL)` for the same reason.
- The runner's ledger is the table `migrate_safe.applied` (name, sha256 of `migration.sql`, applied time). It sits outside the `public` schema, so Prisma's drift check never sees it.
- Each migration runs in one transaction together with its verify queries and a check that existing tables keep their row counts. `BEGIN`/`COMMIT` and `CONCURRENTLY` are refused inside migration files.
- `rollback.sql` is only ever run by `migrate:safe` on a throwaway local database. There is deliberately no command to roll back Supabase; that would be a manual step approved in a PR.
- The CI guard scans only migrations changed against the base branch (on pull requests) or by the push (on `main`). It also fails if a migration that already exists on the base branch is edited.
- "Additive only" is enforced more broadly than the original list (DROP, TRUNCATE, ALTER ... DROP, DELETE/UPDATE without WHERE): RENAME and column type changes are flagged too, as are DELETE/UPDATE inside WITH clauses and DROP inside EXECUTE in DO blocks.
- A destructive migration needs all three: the `destructive-approved` PR label, a `Destructive change reason:` line in its NOTES.md, and `--allow-destructive` when running `migrate:safe`. On pushes to `main` the guard reads the labels of the PR that brought the commit in; a direct push gets no label, so it fails. (A private repository on GitHub's free plan has no branch protection, so this check is the only thing that notices a direct push.)
- Verify queries in NOTES.md must be a single SELECT or WITH ... SELECT with no data-changing words, and always run read-only.
- `prisma.config.ts` only accepts a local database URL, so Prisma CLI commands such as `migrate reset` can never reach Supabase.
- `src/lib/application-state.ts` holds the transition rules (a pure function). The database write that pairs a status change with an `ApplicationEvent` arrives with the seed in PR 1.4, when the Prisma client is first used.

## D13. Row-level security on, with no policies

This refines D2. Supabase serves every table in `public` through its Data API to the `anon` and `authenticated` roles, and the publishable key that unlocks it is public by design. Without row-level security, anyone with that key could read profiles or change application statuses directly, skipping server authorisation, the state machine and the event log.

So every table has row-level security turned on and **no policies**: those roles can neither read nor change any row. The app connects as the table owner, which bypasses row-level security, and authorises every request in server code (D2 still holds: there are no RLS policies to maintain). Every new table must do the same; `tests/integration/constraints.test.ts` checks it, and the migration guard flags `DISABLE ROW LEVEL SECURITY`. Row-level security does not protect views (unless created with `security_invoker`) or `SECURITY DEFINER` functions in `public`, so new ones need the same care.

## D14. No generated data in the demo database (supersedes D3 in part and D4)

Decided by the owner on 2026-11-26. The demo database holds only real, sourced data: the anonymised
placement cohort (215 rows, under one college of kind `DATASET_COHORT`) and the NIRF benchmark
figures (under one college of kind `BENCHMARK` per institute). No generated students, companies,
jobs, drives, applications or offers are seeded, so no invented figure can be mistaken for a real one.

- Demo accounts (student, recruiter, officer) start empty; records people create stay theirs.
- The fictional demo colleges of D3 and the LinkedIn-based jobs of D4 are dropped. The LinkedIn
  dataset is no longer downloaded or used, and the question of real company names on simulated
  drives no longer arises.
- Synthetic data exists only inside tests, created and discarded per test.
- The reconciliation checks are kept for the officer page; their defect detection is proven by
  tests that inject defects into test data, not by a live demo.
- Reports and the reconciliation page need clear empty states.
- Reconciliation has three of the plan's four checks for now. The first ("placed in the report = students with an accepted offer") needs the placement report query and is added with the reports work. CI runs the checks against test data with injected defects; the seeded database has no applications, so passing there is trivially true.
- `npm run seed` applies pending migrations only on the local test database. On Supabase each migration is applied with `npm run migrate:safe -- <name> --target dev --apply`, and the seed refuses to load while any are pending.
- Application events carry an insertion-order `seq` (migration 0003), so the latest event is well defined even when two events share a timestamp.

## D15. Sign-in for the demo (Phase 2)

- Visitors sign in anonymously ("Try the demo"): Supabase gives each visitor a private account with no email or password, so the demo asks for no personal data (what Cloudflare's check on the live site sees is in D24) and visitors never see each other's records. A role is chosen once, during onboarding (PR 2.2).
- Sessions live in httpOnly cookies through `@supabase/ssr` (only server code talks to Supabase, so page scripts never need the token). `src/proxy.ts` (the Next.js 16 name for middleware) refreshes them and sends signed-out visitors away from signed-in-only pages. Server code trusts only `getClaims()`, which verifies the token, and keeps just the user id and the anonymous flag.
- Tests and CI run against Supabase's local stack in Docker (`npm run supabase:start`), never against the real project, and need no secrets (D5 still holds). The e2e setup refuses a non-local Supabase URL and never reuses a server that is already running. `supabase/config.toml` is for the local stack only and must never be pushed to the real project; it allows more anonymous sign-ins per hour than the default so test runs are not rate-limited.
- Turning on anonymous sign-ins in the real Supabase project is a dashboard change, done with the owner's approval when the app is deployed. Known risk to settle first: sign-in runs on the server, so Supabase probably sees the host's IP for every visitor and its hourly anonymous sign-in limit would be shared by all of them, and a script could use it up or fill the user table. Before go-live: turn on Supabase's CAPTCHA for sign-ins (and send the token from the page), and add a job that removes old anonymous users.

## D16. A private demo world per visitor (Phase 2)

- Owner decision (2026-11-27, option B). One anonymous visitor can hold a student, a recruiter and a placement officer profile and switch between them, so someone trying the demo alone can walk through the whole flow in one browser. The approved Phase 2 design (one role per visitor, shared demo colleges) would have left a lone visitor with an empty app and shown visitors each other's data.
- The visitor's Supabase Auth user id is their world. Profiles are unique per (auth user, role); demo colleges and companies carry `owner_auth_user_id`. Real colleges have no owner and can never be joined; a database check keeps demo colleges owned and real ones unowned. A demo college may not take a real college's name (an app-level check that ignores case, spacing and punctuation).
- The active role is kept in an httpOnly cookie. The cookie can only select one of the visitor's own profiles, because the profile is looked up by (verified auth user id, role).
- Every role-gated server action goes through one wrapper (`executeAction`): active profile, role allowed by the permission table (`src/lib/auth/permissions.ts`), input valid (Zod), then the change. The only actions without a role are sign-in, sign-out, creating a role and switching roles; they check the signed-in visitor and validate their input themselves, and only touch that visitor's world. Role areas (`/student`, `/recruiter`, `/officer`) are guarded by the proxy (307 redirect) and again by each page.
- Every query must be limited to the visitor's world. This is the main risk for later phases: the integration tests check two visitors can't see each other's colleges, and reviews must check new queries for the world filter.
- e2e tests run the app against the local Supabase stack's database, with migrations applied first by `scripts/e2e-db.ts` (local only).

## D17. Jobs, drives and offers (Phase 3)

- Owner decisions (2026-11-27, the recommended options):
  - Branches are a fixed list in code (`src/lib/branches.ts`: CSE, IT, ECE, EEE, MECH, CIVIL, CHEM, MBA), used by jobs and student profiles, so eligibility matches exactly. A job with no branches ticked accepts every branch.
  - Once any drive for a job is approved, its package range, minimum CGPA and branches are locked, and they stay locked after the drive is closed; title, description and location stay editable. Students who applied are never judged by changed rules.
  - An offer's package must fall within the job's package range, and its joining date must be within the next 12 months (PR 3.2).
- A recruiter can request a job as a drive only at colleges in their own demo world (D16). A second request for the same job and college is refused while one is requested or approved; after a rejection a new request is allowed. A job can be deleted only while it has no drives.
- Writes to one job are serialised with a row lock (`select ... for update`, taken only on the recruiter's own job), so racing requests can't create duplicate drives or delete a job that just got a drive; integration tests race both cases. Every code path that changes a job's drives must take the same lock first. **Phase 5's drive approval must lock the job row before changing a drive's status**, or an approval could race an edit of the locked fields.
- Applicants (PR 3.2): every status change goes through `transitionApplication` (`src/lib/demo/applications.ts`), which asks the state machine, updates the status only if it is still the one that was read, and writes the `ApplicationEvent` in the same transaction. Racing changes therefore never apply a move the state machine forbids, and never two moves from the same status (a shortlist and a rejection may both apply, one after the other), without a row lock; integration tests race stage changes and offers. Phase 4's student moves (withdraw, accept, decline) must use the same function. The move to "offered" and the offer itself are written in one transaction, and the offer's amount and date are not copied into the audit log. Rejecting needs a confirmation tick, checked on the server too, as it can't be undone. Stage changes and offers are allowed only on drives that were approved (and may since be closed), which is exactly when the job's package range is locked; that is what lets an offer trust the range without the job lock. **Phase 4's apply must only accept approved drives, and if Phase 5 lets an officer reject or reopen an approved drive, it must take the job lock and decide what happens to its applicants first.** Reconciliation now also flags an offered or declined application with no offer.
- No migration was needed: the one-open-drive rule lives in code. If anything other than the recruiter flow ever creates drives (seed, officer tools), add an additive migration with a partial unique index on `drive(job_id, college_id) where status in ('REQUESTED', 'APPROVED')`.

## D18. Student profiles, eligibility and offers (Phase 4)

- Owner decisions (2026-11-27, the recommended options):
  - A student's branch and CGPA lock once they have applied to any drive; graduation year and skills stay editable. Recruiters see the CGPA the student applied with, and nobody is judged by changed facts (the same idea as the job lock in D17).
  - One accepted offer per student. After accepting, a student can't apply to new drives or accept a second offer; their other applications and offers stay as they are, for them to withdraw or decline.
  - The drives list shows only drives the student is eligible for, plus one line counting the others and saying what they need (a higher CGPA, another branch).
- Eligibility is one pure function (`src/lib/eligibility.ts`): the drive is approved, it is at the student's own college, the profile is complete, the CGPA meets the job's minimum, the branch is allowed (no branches means all), and the student has not accepted an offer. The list uses it, and the apply action (PR 4.2) must check it again inside its transaction.
- Profile changes, applying and accepting an offer each lock the student's own profile row first, so they can't race each other.
- Profile limits: branch from the fixed list (D17); graduation year from last year to four years ahead (India's calendar year), checked on the server for a new or changed year only, so a saved year that has since left the range is kept; CGPA 0 to 10 with two decimals; up to 10 skills of 2 to 30 characters, entered comma-separated (repeats dropped before counting).
- Applying (PR 4.2) locks the student's profile row, then the drive's job row in share mode, always in that order, and checks eligibility again under both locks. Saves, accepting an offer and every writer of a job's drives (D17) take one of those locks, so nothing the check reads can change before the application is written. Share mode lets students apply to the same job at once. The application and its APPLIED event are written together by one function (`createApplication`).
- One application per student and drive (a unique key in the first migration, 0001_init). Withdrawing is final: the drive leaves the student's list and they can't apply to it again, which the withdraw form says before they confirm. Withdrawing is allowed before an offer only (the state machine), needs a ticked confirmation checked on the server, and leaves branch and CGPA locked, since recruiters have seen them.
- The student's applications page shows each application's status, its history (from the events) and any offer. Accepting or declining comes in PR 4.3.

## D19. Accepting and declining offers (Phase 4)

- Owner decisions (2026-11-27, the recommended options):
  - One accepted offer per student is enforced twice: in the app, under the student's profile lock, and by the database, with a partial unique index on `application(student_id) where status = 'ACCEPTED'` (migration 0005_one_accepted_offer). The index is on the application because the student id is there; reconciliation already checks that an accepted offer and its application agree. It backs up any future code path (seed, officer tools) that forgets the lock.
  - Accepting and declining each need a ticked confirmation, checked on the server too, as neither can be undone.
  - Once a student has accepted an offer, their other open offers show no Accept button, only Decline, with a line saying why. The server refuses a second accept anyway.
- Accepting or declining (`answerOffer` in `src/lib/demo/student-applications.ts`) locks the student's own profile row, the same first lock as applying and profile saves (D18), then checks under it: the application is the student's own, it has an offer, the offer is still open, and (to accept) the student has not accepted another. The application moves from OFFERED through `transitionApplication` and the offer takes the same answer, in one transaction. It takes no job lock: it reads nothing about the job, and taking the job first could deadlock with applying.
- If the index ever refuses an accept, the student gets the same plain message as the app's own check. Integration tests race two accepts on different offers, an accept and a decline on one offer, and an accept queued behind an apply that is waiting for its job (both finish, the apply first).
- Other applications and offers stay as they are after accepting, for the student to withdraw or decline (D18). Declining doesn't count as placed, so the student can still apply elsewhere.
- Students see an offer's status in their own words ("Waiting for your answer", "You accepted", "You declined"); recruiters keep theirs. The audit log records who answered and which application, never the offer's amount or date.
- Not checked by reconciliation yet: a declined offer on an application that isn't declined. Phase 6 can add it with the other report checks.

## D20. The officer's drive requests (Phase 5)

- Owner decisions (2026-11-27, the recommended options):
  - Phase 5 is two PRs: 5.1 drive requests (approve, reject, close, date) and 5.2 the college's applications table.
  - An officer can reject a drive only while it is requested. An approved drive may have applicants, whose fate would need deciding first (D17), so it can only be closed.
  - Closing is added (`drive.close`, officers only): an approved drive stops taking applications, and its applicants carry on, as D17 already allows stage changes and offers on closed drives. A recruiter may request the job again at that college once it is closed or rejected.
  - Rejecting and closing need a ticked confirmation, checked on the server too. Approving doesn't: it is the normal path, and the form says it fixes the job's package range, minimum CGPA and branches.
  - The drive date is optional, set or cleared on a requested or approved drive, within the same window as a joining date (today to 12 months ahead, India's calendar).
- Every officer change (`src/lib/demo/officer-drives.ts`) first locks the drive's job row `for update`, the lock D17 requires of every writer of a job's drives. The lock query matches only a drive at the college of the officer's own profile (checked in the database, by profile id, auth user and role) in the officer's own world, so nobody can hold a lock on another visitor's job. The status is read only under the lock, and a move from any other status is refused with the drive's current status.
- This takes no other lock, so it can't deadlock with applying (profile, then job in share mode, D18). Integration tests check each change waits for a writer holding the job, that a recruiter's rule change queued behind an approval is refused, that an approval and a rejection queued together behind the job lock end in one, and that a close queued behind an apply lets the apply finish first.
- The officer's drive list shows only drives at their own college, of jobs in their own world, and is empty for any other role.
- The e2e database fixture that approved drives directly is gone: every e2e test now approves through the officer's page.
- PR 5.2, the college's applications (owner: the recommended options): `/officer/applications` lists every application to drives at the officer's own college, of jobs in their own world, newest first, with the student's name, branch and CGPA, the job, company, status and any offer. It is read only: officers make no moves on applications. Filters come from the address bar and are checked with Zod (status, branch, and words of the company or job title, ignoring case); if any filter fails the rules, none are applied, and the page says so. At most 200 rows are shown, with the full count. Empty for any other role.

## D21. Reports, reconciliation and benchmarks (Phase 6)

- Owner decisions (2026-11-27, the recommended options): Phase 6 is three PRs: 6.1 officer reports and CSV export, 6.2 the reconciliation page, 6.3 the Benchmarks page. Reports group by the student's graduation year. No live defect injection: defects are planted only in tests (D14). The Benchmarks page says plainly how its figures were checked: two independent extractions, not yet checked by a person, until the owner's own spot-check is recorded. It also shows a short summary of the anonymised dataset cohort, never under a real college's name.
- PR 6.1: `/officer/reports` shows, for the officer's own college in their own world, the placement rate (placed / registered students, overall and by graduation year; placed means at least one accepted offer) and package statistics from accepted offers (count, lowest, median, average, highest) by branch, by company and by drive. Everything is worked out from the records on each visit (`src/lib/reports.ts`); nothing is stored. Bars are plain CSS, with the numbers always written beside them. The page and the CSV come from one function, so they agree.
- The CSV download (`/officer/reports/export`) checks the role against the permission table (`report.export`) on the server, holds figures only (no names, emails or ids), is not cached, and puts a `'` in front of any cell a spreadsheet would run as a formula.
- One visitor holds at most one student (D16), so a demo world's report covers one student. The statistics over many offers are proven by unit tests.
- Reconciliation check 1 (`placed_count_differs`) is now in place: for each college, the student-side count (student profiles at the college with an accepted offer, the way the report counts placed students) must equal the drive-side count (distinct students with an accepted offer on a drive at that college). The check is SQL and does not run the report's code; an integration test checks the report's placed count against the drive-side count. The two sides agree because students can only apply to their own college's drives (D18); the report's placed count is student-side and its package statistics drive-side.
- Package statistics are grouped by company and drive id, with the name as the label, so two drives with the same job title stay apart.
- PR 6.2: `/officer/reconciliation` runs every check within the officer's own world (D16) and shows each problem as a plain-words title, its detail and the record id (never names or emails), or "All 8 checks passed". The checks' SQL moved to `src/lib/reconciliation-sql.ts` so the app and the scripts share one text. Its only parameter is the world, or null for the whole database (tests and seed). The app sends it through Prisma's `$queryRawUnsafe` with the world as a bound value; the text itself is a constant. Two checks were added (D19): a declined offer on an application that isn't declined, and a declined application whose offer isn't declined. They leave out accepted records, which the accepted checks already report, so one bad offer shows as one problem. There is no button to plant defects (D14): tests plant one of each kind and check the readable message.
- PR 6.3: `/benchmarks` is public and read only, linked from the home page. It shows the NIRF figures of each benchmark institute (colleges of kind BENCHMARK) by programme and graduating year, newest first. Each row shows its year, the NIRF submission it comes from (a link, shown only for an https address), the page and the table. A figure that was not published shows as "not published": nothing is worked out in its place. The page says plainly that each figure was extracted twice, independently, that a few flagged figures were re-read against the source, and that the figures have not yet been checked against the sources by a person. Each institute says "Also checked against the sources by a person" only when every one of its figures is marked `human`; today none is, because no check by a person is recorded yet. The anonymised cohort (kind DATASET_COHORT) is summarised under its dataset name (records, placed, rate, median salary of those placed), never under a college's name. Demo colleges never appear.

## D22. Usage events (Phase 7)

- Owner decisions (2026-11-28, the recommended options): Phase 7 is two PRs: 7.1 recording events and 7.2 the dashboard. The usage cookie lasts one day. The dashboard is for officers only and shows counts for the whole site. Nothing deletes old events yet; the dashboard shows the last 30 days, and a cleanup waits for deployment (Phase 9), since deleting rows needs the owner's sign-off. Migration 0006 adds the database's own checks.
- Four events only (`src/lib/usage.ts`): `page_view`, `apply`, `drive_approved`, `offer_accepted`. A Zod list checks the name in the app, and migration 0006 checks it in the database.
- The session is a random 32-byte value in its own cookie (`cpp_usage`: http-only, same-site lax, one day). It is never taken from the login or the user id. Only its SHA-256 hash is stored, and 0006 refuses anything that isn't a 64-character hex hash, so a raw value can't be stored by mistake. A cookie value the proxy couldn't have set is replaced.
- Routes are stored as page patterns (`/recruiter/jobs/[id]`), never real URLs, so no id or typed text reaches the table. A path that isn't a known page is stored as `other`. A unit test checks every page in `src/app` is known.
- Page views are reported by each page once it is shown (`src/app/usage-beacon.tsx`, in the root layout), on the first load and after every client-side navigation. Counting requests in the proxy was tried first and missed pages: Next shows the page after a form action inside the action's own response, and a prefetched page with no request at all. The report goes to `/usage/page-view` with the path only. It is recorded only if it comes from this site (the `Origin` header) and carries a usage cookie the proxy could have set; the answer is always an empty 204. A body over 1 KB is refused unread. The role is the active role, and only if the signed-in visitor really holds that profile; otherwise it is left empty. The proxy only sets the cookie. The actions check the cookie the same way.
- Apply, drive approved and offer accepted are recorded in their actions, only after the change was saved. A refused or failed action records nothing.
- Anyone can send page-view reports with a cookie the proxy gave them, so a script could inflate the counts. No personal data is at risk and the stored route is always a known pattern or `other`. Signing the cookie with a server secret, or a rate limit, can be added if the counts need to be trusted.
- Recording runs after the response is sent (`after`) and never throws. A failure is logged with the error's kind only, never its message or any value, and the visitor's request carries on.
- Events belong to no demo world, so the dashboard (PR 7.2) counts the whole site. This is the one exception to D16, and it is safe because no row can identify anyone: no names, emails, user or profile ids, real URLs or raw cookie values. Phase 7's "done when" integration test runs the real actions and scans the rows and the captured log output for each of these.
- PR 7.2, the usage dashboard (owner: the recommended options, 2026-11-28): `/officer/usage` is for officers only. The page checks the role, the proxy guards `/officer`, and the new `usage.view` permission (officers only) is checked in `usageReport` before any query. It shows the last 30 days in India's calendar (a day starts at midnight +05:30, the same as the reports), as events per day, events per role and the top 10 routes. A day with no events shows as 0, and every role is listed even at 0. Routes are shown as the stored patterns, with `other` for any page not on the list.
- One query returns counts grouped by day, role and route, and the days, roles, routes and total are all added up from those same rows, so they always agree. The window is two bound values. The query reads `usage_event` only and never selects the session hash. A unit test checks the query's text (comments removed): one tagged query, no join, no other table, no hash, and the window bound rather than written into the text. An integration test shows the report works with no profiles at all, and that the same events show for any officer. The page says plainly that the counts cover the whole site and not just the officer's demo world, that an event also holds a one-way hash of a random visit cookie (which the page never shows), that anyone can send page views so the numbers are a demo and not audited figures, and that days are India's.
- The window is enforced twice: by the SQL bounds (the first India midnight to 30 days later) and by the list of 30 days, which drops any row for another day when the rows are added up. Either alone gives the same page, so deliberately breaking only one of them is not caught; breaking both is caught by the integration test. The SQL bounds keep the query small.
- Migration 0006 is still not applied to the Supabase dev database. Before it is, with the owner's OK: `select count(*) from usage_event;` must be 0, then the dry run, then `--apply`.

## D23. Accessibility and layout (Phase 8)

- Owner decisions (2026-11-28, the recommended options): Phase 8 is three PRs: 8.1 pages and layout, 8.2 forms, 8.3 e2e hardening. The dev-only package `@axe-core/playwright` (pinned, 4.14.1) is added. Tap targets are 44px on a phone or any touch screen. The 360px check is one test, not a fourth Playwright project.
- PR 8.1: one e2e spec (`tests/e2e/accessibility.spec.ts`) builds a world with a job title and college name of the longest allowed length and display and company names of 60 characters, with no spaces, then visits every page. Each page is checked in light and dark for axe rules (WCAG 2.0 to 2.2 A and AA), form-edge contrast (3:1, which axe doesn't measure), a title of its own that no other page shares, and no sideways scrolling. On a phone the same pages are checked at 360px wide and every link, button, field and tick box must be at least 44px tall; a link set in a line of text is exempt, as in WCAG 2.2, and carries the `inline` class.
- What changed: a title for every page (`%s | Campus Placement Portal`), a friendly 404 page and an error page that never shows the error's text, text that wraps anywhere (`overflow-wrap: anywhere` on the body, in place of a `break-words` on each component), one focus ring for keyboard users, darker control borders and a dark-mode pair for every grey text, a hover colour for the dark-mode buttons, `color-scheme: light dark`, the 44px rules in `globals.css`, one shared input style, and a note on links that open in a new tab.
- Left out of the plan on purpose: the skip link. The only block before a page's content is a two-link navigation inside `<main>`, so a skip link would skip nothing (it was built, then removed after review). No `aria-current` either, since that navigation holds "Switch role" and "Account", not the current page. Error text on page load keeps `role="alert"`: axe doesn't flag it and three existing tests rely on it.
- Known limits: the unknown-job page keeps the job page's title ("Job"), because the job page streams and Next has already sent the head when it finds the job missing; for the same reason its status is 200. The dark-mode hover colour, `color-scheme` and `error.tsx` have no test. Colour contrast was measured by axe in a real browser, light and dark; borders by the spec.
- PR 8.2, forms: when the server refuses a form, focus moves to the list of problems, and each field in error gets a red edge, its own message underneath and `aria-invalid`. Hints and messages are read as the field's description (`aria-describedby`), not as part of its name. For a group of tick boxes the edge goes around the boxes and each box carries `aria-invalid`, because ARIA doesn't allow it on the group. The place for the "saved" message is always on the page, empty, so a screen reader announces the message when it arrives.
- Focus moves once per refusal. Next keeps recent pages and re-runs their effects when one is shown again, so without that rule, coming back to a page pulled focus to an old refusal (found in review, and now tested).
- Different from the 8.2 plan: optional fields say "(optional)" and required ones carry no mark, because most fields are required. The mark stays in the label, so it is read with the name, and the forms add no explanation of it. The drive date and Branches are optional and now say so. The list of problems is put on the page only when a form is refused, since focus moves to it.
- The field components now run in the browser too, because they read the server's answer from the form around them. The shared input style moved to `src/components/input-style.ts`, which server pages can also use.
- PR 8.3, e2e hardening. New checks: once an offer has been accepted, all 8 reconciliation checks still pass; a visitor who opens another role's page lands on their own page in the browser, where before only the redirect itself was checked (its status code and where it points); page-view reports that must be ignored are followed by one that must be recorded, in place of a fixed one-second wait, and new integration tests check that such reports are stored nowhere at all; and every route on the usage page must look like a stored pattern, in place of looking for one that might not be in the top ten.
- The e2e database now holds one made-up institute and one made-up dataset cohort (`scripts/e2e-db.ts`, local databases only). So the Benchmarks page is tested with figures on it, including that links to other sites say they open in a new tab, and the accessibility checks see it that way too. No test covers the page's "nothing is loaded" text any more, or "Not yet checked against the sources by a person", which every real institute shows today: the made-up figures are marked as checked.
- Settings: each failed try keeps a trace and a screenshot, and CI uploads them when a run fails. A test that passes only on its second try is marked on a pull request and fails the run on `main`. CI runs one test at a time, as it already did, because its machine has two cores. Assertions wait up to 10 seconds instead of 5. CI jobs stop after 10 minutes, or 30 for e2e. The e2e run also stops after 10 failed tests or 20 minutes, whichever comes first, because GitHub cancels a job that reaches its limit and then skips the upload.
- Different from the 8.3 plan: there is no new test for a student turned away by branch, because `student-drives.spec.ts` already has one. CI doesn't cache Playwright's browser: in the three runs measured, the download took about 10 seconds each time, and the slow runs (up to 4 minutes for that step) were waiting for Ubuntu's package server, which a cache wouldn't speed up.

## D24. Going live (Phase 9)

- Owner decisions (2026-12-24): the live site uses the existing Supabase project, which the scripts go on calling `dev`. The repo goes public with its history and pull requests; only the descriptions of #4 and #5 are corrected, and new commits use GitHub's private address. Demos are to be deleted after 30 days (PR 9.3). The app runs on Vercel, and everything stays on free plans.
- PR 9.1, ready to host. The database's root certificate can be given as text (`DB_CA_CERT`), because the host has no copy of the file. Giving it both ways is an error, and so is anything that can't be read as a certificate; certificate checks are never turned off. A database address that can't be read is refused with a message that repeats none of it: the standard error holds the whole address, password included, and a host writes errors to its log (found in review). Pages and their queries run in Mumbai, next to the database. Only `main` is deployed, because a preview of another branch would need the live database. Node is fixed at 24, the version CI tests.
- Every page, file and redirect of the app carries five security headers (`next.config.ts`). The content security policy covers framing, forms, relative links and plug-ins, but not scripts: Next puts small scripts inside its pages, and allowing exactly those takes a new value on every request, which the prebuilt parts of the pages can't have.
- `npm run check:live` looks at the live site from outside and only reads: the public pages, the closed pages, the number of benchmark figures, and the security headers on each of them. An e2e test runs the same checks against every build.
- Known problems in packages (`npm audit`, 2026-12-24): `cross-spawn` and `minimatch` are updated. The rest come with Prisma 7's command-line tool and go away only with Prisma 8, a major upgrade. None of those packages is in the built app (checked in the build's own file lists). They run on a developer's computer, in CI and while the host builds the app, but not on the live site.
- PR 9.2, the check on "Try the demo" (D15 asked for it before going live). It is Cloudflare Turnstile, and it is on only where `TURNSTILE_SITE_KEY` is set. Its token goes with the form to the server and on to Supabase, which verifies it. With the setting on, a form without a usable token is refused before Supabase is asked.
- A token is meant for one try and lasts a few minutes. (Cloudflare may let quick repeats through, so the hourly limit is the real ceiling, not the check.) So a try that was refused gets a new check (Next rebuilds that part of the page after each refusal; a test makes sure), and so does coming back to the home page, where Next would otherwise bring back the old one. On the live site, starting a demo now needs JavaScript and Cloudflare; the page says so when JavaScript is off, when the check can't load, and when a filter puts something else in its place.
- Cloudflare sees each signed-out visitor of the live home page: the network address, what the browser says about itself, and this site's address. The app stores none of it.
- The page looks the same whether or not Supabase enforces the check, so `npm run check:sign-in` sends a made-up token and passes only if it is refused. The guide has it run before anonymous sign-ins are turned on.
- Supabase counts anonymous sign-ins by the address they come from, and all of ours come from the site's own server. Passing on each visitor's address would take a second, far more powerful Supabase key on the server, so instead the shared limit is raised and the check keeps scripts from using it up. When the limit is reached, the page says so.
- Tests never contact Cloudflare. The e2e tests run a second copy of the built app with the setting on and a stand-in for Cloudflare's script (`tests/e2e/captcha.spec.ts`). Cloudflare's real script was tried by hand on a developer's computer, with the test keys Cloudflare publishes: one always passes, one always fails. The local Supabase stack isn't set up to verify tokens, so an accepted token is first tried on the live site.
- PR 9.3, deleting old demos (D15 asked for it before going live; the owner signed off these rules on 2026-12-24, as D22 requires). Once a day `/cron/cleanup` deletes every anonymous account more than 30 days old with all its records, records whose account is already gone, and usage events more than 60 days old. The dashboard shows only the last 30 days, so it never misses them. The home, roles and account pages say when a demo is deleted.
- The 30 days count from the start of the demo, not from the last visit, so the date a visitor is told never moves.
- It is one transaction: a failure deletes nothing and is tried again the next day. Real colleges have no owner, and no delete matches a college without one. An account that isn't anonymous is never deleted. If the accounts table were ever hidden from the app, every demo would look abandoned, so the job then stops with an error instead (`row_security = off`; a test tries it).
- A visitor whose account was just deleted can still hold a valid sign-in for up to an hour. Anything they create in that time belongs to no account, and the next day's run deletes it.
- The address is public, so it needs `CRON_SECRET`. Without a secret of at least 16 characters on the server, every call is refused. Its answer and its log line hold three counts and nothing else.
