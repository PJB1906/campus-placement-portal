# Campus Placement Portal

A portfolio web app for campus placements with three roles: students, placement officers and recruiters.

**This is a portfolio project with no real users.** Demo data is partly derived from public datasets and partly synthetic; a full breakdown will be added here as the data pipeline lands.

Work in progress. Stack: Next.js (App Router), TypeScript, Postgres on Supabase, Prisma, Tailwind CSS, Vitest, Playwright, GitHub Actions.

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
