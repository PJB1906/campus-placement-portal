# Campus Placement Portal

A web app for campus placements. Recruiters post jobs, placement officers approve drives, and students apply and answer offers.

**Live site: https://campus-placement-portal-lovat.vercel.app**

This is a portfolio project with no real users.

![The placement officer's overview](docs/images/laptop-officer-overview.png)

## What it does

- **Student:** fills in a profile, applies to the drives they qualify for, and accepts or declines offers.
- **Recruiter:** posts jobs, requests drives at colleges, shortlists and interviews applicants, and makes offers.
- **Placement officer:** approves drives, follows applications and reads placement reports.

## Try it

Open the live site and choose **Log in to the demo**. You need no email and no password, and you play all three roles yourself. Please use made-up names. Your demo is private and is deleted after 30 days.

1. Log in as placement officer and make up a college.
2. Log in as recruiter, post a job and request a drive.
3. Switch to officer and approve the drive.
4. Log in as student, fill in the profile and apply.
5. Switch to recruiter, shortlist, interview and make an offer.
6. Switch to student and accept it.

## Built with

Next.js, TypeScript, Tailwind CSS, Prisma, Supabase (Postgres), Zod, Vitest and Playwright. It runs on Vercel.

## Run it on your computer

You need Node.js 24 and Docker, with Docker running.

```bash
git clone https://github.com/PJB1906/campus-placement-portal.git
cd campus-placement-portal
npm install
npm run supabase:start
npm run dev:local
```

Then open http://localhost:3000.

## Tests

```bash
npm test                          # unit tests
npx playwright install chromium   # once, for the browser tests
npm run test:e2e                  # browser tests, on the local Supabase
```

The database tests need `docker compose up -d` and this line in `.env.local`. Then run `npm run test:integration`.

```bash
TEST_DATABASE_URL=postgresql://postgres@localhost:54329/placement_test
```

## Data

- Everything inside a demo is made up.
- The figures on the [Benchmarks page](https://campus-placement-portal-lovat.vercel.app/benchmarks) are real. They come from the NIRF submissions of IIT Madras, IIM Lucknow and NIT Delhi, and from an anonymised public dataset by Ben Roshan. Software read the NIRF figures from the files; no person has checked them yet.
- All sources and licences: [data/SOURCES.md](data/SOURCES.md).

## More

- [Design decisions](docs/DECISIONS.md)
- [Putting it online](docs/DEPLOY.md)
