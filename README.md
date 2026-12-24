# Campus Placement Portal

A web app for campus placements in India, with three roles: students, placement officers and recruiters. A recruiter posts a job and requests a drive at a college, the college's placement officer approves it, eligible students apply, and the recruiter takes applicants through to an offer. The officer's reports are worked out from those records.

**Live site: https://campus-placement-portal-lovat.vercel.app**

This is a portfolio project. It has no real users.

![The placement officer's overview: the next step, four counts, the newest applications and a chart by status](docs/images/laptop-officer-overview.png)

## Why

Campus placements can end up in spreadsheets and email. That makes three things hard, and this project is about getting them right:

- **Rules that hold.** A student can apply only to an approved drive at their own college, if their branch and CGPA fit. An application moves only through allowed steps, and a student can accept only one offer.
- **Numbers that can be trusted.** Reports are worked out from the records each time, not kept as separate totals. A reconciliation page checks the records against each other and lists anything that doesn't add up.
- **Privacy.** Every visitor's demo is separate, and the app's own logs and usage counts hold no personal data.

## Try it

Choose **Log in to the demo** on the live site, then a role. Each role has its own login, and none asks for an email address or a password. Your first login starts a private demo that is empty at first, and you play all three roles in it yourself. The menu behind your name, at the top of each role's pages, takes you to another role, and **Log out** there leaves the one you are in. Each role's overview says what to do next, so you can follow that or the list below. Please use made-up names. The demo is deleted 30 days after you start it. On the **Account** page you can end it before that: nobody can get back into it then, but what you typed stays stored until the 30 days are over. Cloudflare's check on the login that starts a demo sees your network address; the app doesn't store it.

1. **Placement officer:** log in, with a made-up college.
2. **Recruiter:** log in, with a made-up company. Post a job and, on its page, request a drive at your college.
3. **Placement officer:** open **Drive requests** and approve the drive. Students can't see it before that.
4. **Student:** log in, fill in the profile, open **Find drives** and apply.
5. **Recruiter:** open the job, shortlist the applicant, mark them as interviewed and make an offer.
6. **Student:** accept the offer under **Your applications**.
7. **Placement officer:** open **Reports** and **Reconciliation**.

The [Benchmarks page](https://campus-placement-portal-lovat.vercel.app/benchmarks) shows real placement figures and needs no demo.

## What each role can do

| Role              | Can do                                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Student           | Fill in a profile, see and filter the drives they are eligible for, apply, withdraw, accept or decline an offer                                                                            |
| Recruiter         | Post and edit jobs, request drives, shortlist, interview or reject applicants, make offers                                                                                                 |
| Placement officer | Approve, reject, date and close drives, filter and sort the college's applications, see placement reports and download them as CSV, check the records, see how much the whole site is used |

An application follows these steps, and no others:

```mermaid
stateDiagram-v2
    [*] --> Applied: student applies
    Applied --> Shortlisted: recruiter
    Shortlisted --> Interviewed: recruiter
    Interviewed --> Offered: recruiter
    Offered --> Accepted: student
    Offered --> Declined: student
    note right of Interviewed
      At any step before an offer, the recruiter
      can reject and the student can withdraw.
    end note
```

| Choosing a role to log in to                                                            | Student: drives to apply to                                                            |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| ![The login page with a card for each role](docs/images/laptop-login.png)               | ![A student's list of drives they can apply to](docs/images/laptop-student-drives.png) |
| **Recruiter: making an offer**                                                          | **Placement officer: reports**                                                         |
| ![The offer form on a recruiter's job page](docs/images/laptop-recruiter-applicant.png) | ![The placement report of a college](docs/images/laptop-officer-reports.png)           |

It works on a phone too:

<img src="docs/images/phone-student-drives.png" alt="The list of drives on a phone" width="240"> <img src="docs/images/phone-recruiter-applicant.png" alt="The offer form on a phone" width="240"> <img src="docs/images/phone-officer-reports.png" alt="The placement report on a phone" width="240">

All names in the pictures are made up.

## How it works

```mermaid
flowchart LR
    B[Visitor's browser]
    T[Cloudflare Turnstile<br>CAPTCHA]
    subgraph V[Vercel, Mumbai]
        P[Proxy<br>session and role areas]
        A[Next.js pages and<br>server actions]
        C[Daily cleanup job]
    end
    subgraph S[Supabase, Mumbai]
        U[Auth<br>anonymous accounts]
        D[(Postgres)]
    end
    B -->|starts a demo| T
    B --> P --> A
    P -->|checks and renews the session| U
    A -->|sign-in, with the CAPTCHA token| U
    U -->|checks the token| T
    A -->|Prisma| D
    C -->|deletes old demos and usage events| D
```

(The proxy itself may run in another Vercel region. It never touches the database.)

- **Stack:** Next.js (App Router), TypeScript, Tailwind CSS, Prisma, Postgres and sign-in on Supabase, Zod, Vitest and Playwright. It runs on Vercel.
- **The server decides.** Every change made in a role checks that role and validates the input on the server. Every query for demo records is limited to that visitor's own demo.
- **The database is a second line of defence.** It refuses a second accepted offer or an unknown usage event, for example, even if the app's own check were missing. Row-level security is on, with no policies, so Supabase's public API can't read or change any of the app's tables.
- **One state machine** ([src/lib/application-state.ts](src/lib/application-state.ts)) decides every status change, and each change is written to a history.
- **Locks** keep two changes that arrive at once from breaking a rule, such as an approval and an edit of the same job.

The reasons behind these choices are in [docs/DECISIONS.md](docs/DECISIONS.md).

## Which data is real

| Data                                                       | Real or made up                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 45 placement figures of IIT Madras, IIM Lucknow, NIT Delhi | Real, from the files each institute submitted to NIRF. Each links to its source |
| 215 student records, shown only as a summary               | A public, anonymised dataset. Its college isn't named                           |
| Colleges, companies, jobs and students inside a demo       | Made up by whoever is trying the demo. The site adds none of its own            |
| Everything in the tests and the pictures above             | Made up                                                                         |

**The NIRF figures haven't been checked by a person yet.** They were taken from the source files by software, twice and separately, and then compared with the files by a third program. All of them agreed, which makes mistakes unlikely but not impossible. The page says so beside the figures.

## Run it on your computer

You need [Node.js](https://nodejs.org) 24 and [Docker](https://www.docker.com), with Docker running. You don't need a Supabase account or a settings file.

```bash
git clone https://github.com/PJB1906/campus-placement-portal.git
cd campus-placement-portal
npm install
npm run supabase:start   # a local Supabase in Docker; the first start downloads it
npm run dev:local        # prepares the local database and starts the app
```

Then open the address it prints, normally http://localhost:3000. The Benchmarks page shows made-up figures there.

While the local Supabase runs, other devices on your network may be able to reach it, so use a network you trust. `npm run supabase:stop` stops it.

To use a Supabase project of your own instead, copy `.env.example` to `.env.local` and fill it in. Apply every migration to it, in order (see [Database changes](#database-changes)), turn on anonymous sign-ins in Supabase, and use `npm run dev`. [docs/DEPLOY.md](docs/DEPLOY.md) explains the settings and how to put the app online.

## Tests

```bash
npm run typecheck
npm run lint
npm run format:check
npm run check:emails              # no email address outside example.test in the files (it can't read pictures)
npm test                          # unit tests
```

The integration tests need a second, empty Postgres. Start it with `docker compose up -d`, and put this line in `.env.local`:

```bash
TEST_DATABASE_URL=postgresql://postgres@localhost:54329/placement_test
```

```bash
npm run test:integration          # rules, locks, reports and migrations on a real Postgres
npx playwright install chromium   # once
npm run supabase:start            # if it isn't running yet
npm run test:e2e                  # whole flows in a browser, on the local Supabase
```

The browser tests run at phone, tablet and laptop widths, and check every page for accessibility problems. GitHub runs all of these on every pull request.

`npm run screenshots` takes the pictures in this file and on the home page again, and draws the one for shared links and the phone icons. It needs the same setup as the browser tests.

## Database changes

Each migration has its own folder in [prisma/migrations](prisma/migrations), with the change, a tested way back (`rollback.sql`) and notes on why and how it was checked. It is applied by a small script instead of Prisma's own command. The script needs the Postgres and the `TEST_DATABASE_URL` line from [Tests](#tests):

```bash
npm run migrate:safe -- <name>                        # tries it on a throwaway database, changes nothing else
npm run migrate:safe -- <name> --apply                # applies it to the local test database
npm run migrate:safe -- <name> --target dev --apply   # applies it to the Supabase project in .env.local
```

Each one is applied in one transaction and checked afterwards. Migrations normally only add things. The few that remove or rewrite something need a written reason, a label on the pull request, and `--allow-destructive` when they are applied.

## Known limits

- One demo has one student, so its reports cover one person. The statistics over many offers are covered by tests.
- Starting a demo on the live site needs JavaScript and Cloudflare. All visitors together can start about 100 demos an hour.
- The usage page counts the whole site, and anyone could inflate its numbers with a script.
- It runs on free plans. Supabase may pause the database after a quiet week, and then the site stops working until it is resumed.
- There is no email, no payment and no file upload.

## Credits

- **Campus Recruitment** by Ben Roshan, from [OpenML dataset 43307](https://www.openml.org/d/43307), CC0. The 215 anonymised records.
- **NIRF submissions** of [IIT Madras](https://www.iitm.ac.in/sites/default/files/NIRF/NIRF_Engineering_2026.pdf), [IIM Lucknow](https://iiml.ac.in/sites/default/files/2026-04/Data%20submitted%20to%20India%20Rankings%202026%20by%20IIM%20Lucknow.pdf) and [NIT Delhi](https://media.nitdelhi.ac.in/uploads/web_media/NIRF-DATA-2024@nitdelhi4150d3f8-7c55-48f7-aa4c-d5772b99eafd.pdf). Totals and medians only.
- **campus-placement** by Soham Roy, [Mendeley Data](https://data.mendeley.com/datasets/795k59sg3z/1) (doi:10.17632/795k59sg3z.1), CC BY 4.0. Used only to check the first dataset; no rows come from it.

Checksums, licences and how each source is used: [data/SOURCES.md](data/SOURCES.md).
