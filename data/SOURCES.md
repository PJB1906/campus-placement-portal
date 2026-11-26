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

Requests go only to `www.openml.org` / `openml.org` and `data.mendeley.com`. Mendeley's download link
redirects to its file storage on Amazon S3 (`prod-dcd-datasets-public-files-eu-west-1.s3.eu-west-1.amazonaws.com`),
which the owner approved on 2026-11-26 as a redirect target for that one file.

## Sources considered and not used

- Hugging Face `Krooz/Campus_Recruitment_CSV`: a different dataset (CGPA, internships, projects;
  about 10,000 rows), not a mirror of the placement data.
- ICAR Krishi record for "Placement Data": host did not resolve; kept as a provenance note only.
- Kaggle originals: need a login and API key, which this project does not use.

NIRF benchmark files for real institutes are added separately, each figure with its source and page.
