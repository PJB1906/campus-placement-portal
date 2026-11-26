# Data sources

Raw files are **not** committed. `npm run seed:download` fetches them into `data/raw/` (git-ignored),
checks each source's licence, checksum, exact size, columns and row count against the values below
(every request and redirect must be https on an approved host), and writes `data/raw/manifest.json`.
`npm run seed:check` re-checks the checksum, size, columns and row count of files already downloaded.

Downloaded and verified on 2026-11-26.

| Id                    | What                                                                                                      | Source                                                                                                            | Licence                        | Bytes       | Rows × columns | Checksum                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------ | ----------- | -------------- | ------------------------------------------------------------------------- |
| `openml-43307`        | Campus Recruitment: anonymised MBA placement cohort (Ben Roshan, originally on Kaggle)                    | [OpenML 43307](https://www.openml.org/d/43307), file `Campus-Recruitment.arff`                                    | CC0: Public Domain             | 20,980      | 215 × 15       | md5 `b7189671dc0c08ada5a6ad2fa5d9aed4`                                    |
| `openml-45952`        | LinkedIn Job Postings 2023-2024 (arshkon, originally on Kaggle)                                           | [OpenML 45952](https://www.openml.org/d/45952), file `Linkedin_Job_Postings.arff`                                 | CC BY-SA (as listed on OpenML) | 521,840,572 | 123,849 × 28   | md5 `dfcd8cb9d824076c831b3d74a96b8175`                                    |
| `mendeley-795k59sg3z` | campus-placement by Soham Roy (Mendeley Data, version 1, published 2026-07-08, doi:10.17632/795k59sg3z.1) | [Mendeley Data 795k59sg3z](https://data.mendeley.com/datasets/795k59sg3z/1), file `Placement_Data_Full_Class.csv` | CC BY 4.0                      | 19,712      | 215 × 15       | sha256 `f4f6ad9e13313a7edd12a71d88adfcec3e5153bf45469199c44e6d47c5de4bd3` |

## How each source is used

Planned use (the loader and generator are later steps and not built yet):

- **OpenML 43307** is the real, anonymised student cohort. It will feed the cohort table and the
  distributions (marks, specialisation mix, placement rate, salary) used to generate synthetic data.
  It has no names or other direct identifiers.
- **OpenML 45952** will supply company names, job titles, skills and descriptions (with contact details removed), with locations mapped to Indian cities and packages generated in INR; the dataset's salary fields are not used. Job descriptions can contain contact details, so personal
  data must be removed before anything is loaded. The postings were scraped from LinkedIn: LinkedIn's
  terms may also apply, and the licence on the original Kaggle page is unconfirmed; OpenML lists
  CC BY-SA with no version. Material derived from it is shared under the same licence.
- **Mendeley 795k59sg3z** is used only as a cross-check. On 2026-11-26 all 215 rows matched OpenML
  43307 exactly (0 differences), confirming it is a re-upload of the same file. No rows are taken from it.

## Hosts

Requests go only to these hosts, each checked on every redirect hop:

- `www.openml.org` / `openml.org` (OpenML datasets)
- `data.mendeley.com`, plus Mendeley's file storage on Amazon S3
  (`prod-dcd-datasets-public-files-eu-west-1.s3.eu-west-1.amazonaws.com`), approved by the owner on
  2026-11-26 as a redirect target for that one file
- `www.iitm.ac.in`, `iiml.ac.in` and `media.nitdelhi.ac.in` (NIT Delhi's file server, linked from its
  official NIRF page), each for its own NIRF file only

## Sources considered and not used

- Hugging Face `Krooz/Campus_Recruitment_CSV`: a different dataset (CGPA, internships, projects;
  about 10,000 rows), not a mirror of the placement data.
- ICAR Krishi record for "Placement Data": host did not resolve; kept as a provenance note only.
- Kaggle originals: need a login and API key, which this project does not use.

## NIRF benchmark files

Official "data submitted for India Rankings" PDFs, downloaded from each institute's own NIRF page on
2026-11-26 and pinned by size and sha256. Only aggregate figures are taken from them (graduating,
placed and median salary per programme and year), into `data/benchmarks.json`, each with its page.

| Institute   | File                                                                                                                                                                          | Edition   | Bytes   | sha256                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------- | ------------------------------------------------------------------ |
| IIT Madras  | [NIRF_Engineering_2026.pdf](https://www.iitm.ac.in/sites/default/files/NIRF/NIRF_Engineering_2026.pdf) (Engineering)                                                          | NIRF 2026 | 218,482 | `2ff699c6b1491a8b8e3fa31786e1105000bd8406c146c00bdd9b51ab81e93e1c` |
| IIM Lucknow | [Data submitted to India Rankings 2026](https://iiml.ac.in/sites/default/files/2026-04/Data%20submitted%20to%20India%20Rankings%202026%20by%20IIM%20Lucknow.pdf) (Management) | NIRF 2026 | 53,092  | `d107c7620d29458493c19bdb3431d2f0bfe9d973176842d4b310ac52d1c6a4f5` |
| NIT Delhi   | [NIRF-DATA-2024.pdf](https://media.nitdelhi.ac.in/uploads/web_media/NIRF-DATA-2024@nitdelhi4150d3f8-7c55-48f7-aa4c-d5772b99eafd.pdf) (newest on its page)                     | NIRF 2024 | 8,674   | `40dde8d09562b4a07a1cc7d0fac2bcf3bb19bf1f8d0e3667a2addde956dcfab4` |

How figures are checked (DECISIONS D9): a first extraction (`data/benchmarks.json`) and an
independent second extraction (`data/benchmarks.verify.json`) are compared by
`npm run benchmarks:compare`; figures that agree are marked `agent`. The owner then spot-checks each
source against the PDF and records it in `data/benchmarks.spotcheck.json`. `npm run benchmarks:check`
shows which sources may be loaded. Agreement between two extractions reduces errors; it does not
prove correctness.

Licence: the NIRF files state no licence. They are public disclosures each institute submits to NIRF
and publishes on its own website; only aggregate figures are used, each credited with a link to its
source. The owner accepted this on 2026-11-26.

Status: nothing is loaded into the database yet. The seed step that adds a benchmarks table and
loader must use the same checks (`validateBenchmarks` with the pinned files, then `loadableFigures`).
`npm run benchmarks:record-spotcheck` records the owner's result for one source; a recorded check
stores a fingerprint of that source's figures, so editing them afterwards blocks the source again.
A failed check sends every figure of that source back to unverified.

Current state (2026-11-26): the owner delegated the spot-check. All 45 figures were checked by a
third, separate machine reading of the PDFs and all matched (value and page). The record says
`checked_by: "agent, delegated by owner"`; no figure is marked as checked by a person.
