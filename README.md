# Campus Placement Portal

A portfolio web app for campus placements with three roles: students, placement officers and recruiters.

**This is a portfolio project with no real users.** Demo data is partly derived from public datasets and partly synthetic; a full breakdown will be added here as the data pipeline lands.

Work in progress. Stack: Next.js (App Router), TypeScript, Postgres on Supabase, Prisma, Tailwind CSS, Vitest, Playwright, GitHub Actions.

## Data and credits

No real users, and no real personal data. Datasets are downloaded by `npm run seed:download`; raw files are never committed. Full details, checksums and licences: [data/SOURCES.md](data/SOURCES.md).

- **Campus Recruitment** placement cohort, by Ben Roshan, via [OpenML dataset 43307](https://www.openml.org/d/43307). CC0. Anonymised. Planned use: a cohort view and the distributions behind the synthetic data.
- **LinkedIn Job Postings (2023-2024)**, by arshkon, via [OpenML dataset 45952](https://www.openml.org/d/45952), licensed [CC BY-SA](https://creativecommons.org/licenses/by-sa/) as listed on OpenML (no version given). The postings were scraped from LinkedIn; LinkedIn's terms may also apply, and the licence on the original Kaggle page is unconfirmed. Planned use: company names, job titles, skills and descriptions (with contact details removed), with locations mapped to Indian cities and packages generated in INR; the dataset's salary fields are not used. Every drive, application and offer built on it will be labelled as simulated. Material derived from it is shared under the same licence.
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
npm run test:e2e      # builds the app, runs Playwright at phone, tablet and laptop widths
```
