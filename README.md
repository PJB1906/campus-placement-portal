# Campus Placement Portal

A portfolio web app for campus placements with three roles: students, placement officers and recruiters.

**This is a portfolio project with no real users.** The database holds only real, sourced public data (an anonymised placement cohort and NIRF figures for three institutes); there are no generated students, companies or applications. "Try the demo" gives each visitor a private, anonymous demo that starts empty: they can act as a placement officer, a recruiter and a student, one at a time, and create their own made-up college and company. Visitors never see each other's demos.

Work in progress. Stack: Next.js (App Router), TypeScript, Postgres on Supabase, Prisma, Tailwind CSS, Vitest, Playwright, GitHub Actions.

## Data and credits

No real users, and no real personal data. Datasets are downloaded by `npm run seed:download`; raw files are never committed. Full details, checksums and licences: [data/SOURCES.md](data/SOURCES.md).

- **Campus Recruitment** placement cohort, by Ben Roshan, via [OpenML dataset 43307](https://www.openml.org/d/43307). CC0. Anonymised. Planned use: a read-only cohort statistics page.
- **NIRF data** submitted by IIT Madras, IIM Lucknow and NIT Delhi to India Rankings, from each institute's own NIRF page. Aggregate figures only; the planned Benchmarks page will show each with its source and edition.
- **campus-placement**, by Soham Roy, [Mendeley Data 795k59sg3z](https://data.mendeley.com/datasets/795k59sg3z/1) (doi:10.17632/795k59sg3z.1), CC BY 4.0. Used only to cross-check the cohort data; no rows are taken from it.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev
```

## Checks

```bash
npm run typecheck
npm run lint
npm run format:check
npm test              # unit tests
npm run test:integration  # needs Postgres: docker compose up -d
npm run supabase:start   # local Supabase (auth, API, database) in Docker, needed by the e2e tests
npm run test:e2e      # builds the app against local Supabase, runs Playwright at phone, tablet and laptop widths
```
