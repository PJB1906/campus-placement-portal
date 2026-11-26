/**
 * Loads the real data (DECISIONS D14) in one transaction: the anonymised cohort under one
 * DATASET_COHORT college, and NIRF figures for sources that pass the benchmark gate (D9) under one
 * BENCHMARK college per institute. Safe to run again: existing rows are found or updated, never
 * duplicated. Creates no people, companies, jobs, drives, applications or offers.
 */
import type { Client } from "pg";
import { loadableFigures, type BenchmarkFigure, type Metric, type SpotCheck } from "./benchmarks";
import { COHORT_COLLEGE, type CohortRow } from "./cohort";

export type InstituteInfo = Record<string, { city: string; nirfPage: string }>;

export type LoadInput = {
  cohort: CohortRow[];
  benchmarks: BenchmarkFigure[];
  spotChecks: SpotCheck[];
  institutes: InstituteInfo;
};

export type LoadResult = { cohortRows: number; benchmarkFigures: number; blockedSources: number };

const METRIC: Record<Metric, string> = {
  graduating: "GRADUATING",
  placed: "PLACED",
  median_salary_inr: "MEDIAN_SALARY_INR",
};

async function upsertCollege(
  client: Client,
  c: { name: string; city: string; kind: string; sourceUrl: string },
): Promise<string> {
  const res = await client.query<{ id: string }>(
    `insert into college (name, city, kind, source_url) values ($1, $2, $3, $4)
     on conflict (name, kind) do update set city = excluded.city, source_url = excluded.source_url
     returning id`,
    [c.name, c.city, c.kind, c.sourceUrl],
  );
  const id = res.rows[0]?.id;
  if (!id) throw new Error(`could not create college ${c.name}`);
  return id;
}

async function loadCohort(client: Client, rows: CohortRow[]): Promise<void> {
  const collegeId = await upsertCollege(client, COHORT_COLLEGE);
  for (const r of rows) {
    await client.query(
      `insert into cohort_record (college_id, source_row_no, gender, ssc_percent, ssc_board, hsc_percent, hsc_board,
         hsc_stream, degree_percent, degree_type, work_experience, etest_percent, specialisation, mba_percent, placed, salary)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       on conflict (source_row_no) do nothing`,
      [
        collegeId,
        r.sourceRowNo,
        r.gender,
        r.sscPercent,
        r.sscBoard,
        r.hscPercent,
        r.hscBoard,
        r.hscStream,
        r.degreePercent,
        r.degreeType,
        r.workExperience,
        r.etestPercent,
        r.specialisation,
        r.mbaPercent,
        r.placed,
        r.salary,
      ],
    );
  }
}

async function loadBenchmarks(client: Client, figures: BenchmarkFigure[], institutes: InstituteInfo): Promise<void> {
  const collegeIds = new Map<string, string>();
  for (const f of figures) {
    let collegeId = collegeIds.get(f.institute);
    if (!collegeId) {
      const info = institutes[f.institute];
      if (!info) throw new Error(`no city or NIRF page recorded for ${f.institute}`);
      collegeId = await upsertCollege(client, {
        name: f.institute,
        city: info.city,
        kind: "BENCHMARK",
        sourceUrl: info.nirfPage,
      });
      collegeIds.set(f.institute, collegeId);
    }
    if (f.verified_by === null) throw new Error("an unverified figure reached the loader");
    await client.query(
      `insert into benchmark_figure (college_id, programme, year, metric, value, nirf_year, source_url, source_sha256,
         page, table_ref, verified_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       on conflict (college_id, programme, year, metric, nirf_year) do update set
         value = excluded.value, source_url = excluded.source_url, source_sha256 = excluded.source_sha256,
         page = excluded.page, table_ref = excluded.table_ref, verified_by = excluded.verified_by`,
      [
        collegeId,
        f.programme,
        f.year,
        METRIC[f.metric],
        f.value,
        f.nirf_year,
        f.source_url,
        f.sha256_of_source,
        f.page,
        f.table_ref,
        f.verified_by,
      ],
    );
  }
}

export async function loadRealData(client: Client, input: LoadInput): Promise<LoadResult> {
  const { load, blocked } = loadableFigures(input.benchmarks, input.spotChecks);
  await client.query("begin");
  try {
    await loadCohort(client, input.cohort);
    await loadBenchmarks(client, load, input.institutes);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  }
  return { cohortRows: input.cohort.length, benchmarkFigures: load.length, blockedSources: blocked.length };
}
