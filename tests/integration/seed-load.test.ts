// Loading the real data (D14): the cohort and gated NIRF figures. Inputs here are small and made up;
// `npm run seed` loads the real files.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { figuresFingerprint, type BenchmarkFigure, type SpotCheck } from "../../scripts/seed/lib/benchmarks";
import type { CohortRow } from "../../scripts/seed/lib/cohort";
import { loadRealData, type LoadInput } from "../../scripts/seed/lib/load";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

const cohort: CohortRow[] = [1, 2, 3].map((n) => ({
  sourceRowNo: n,
  gender: n % 2 ? "M" : "F",
  sscPercent: 60 + n,
  sscBoard: "Central",
  hscPercent: 70,
  hscBoard: "Others",
  hscStream: "Science",
  degreePercent: 65,
  degreeType: "Sci&Tech",
  workExperience: n === 2,
  etestPercent: 80,
  specialisation: "Mkt&Fin",
  mbaPercent: 62.5,
  placed: n !== 3,
  salary: n !== 3 ? 250000 + n : null,
}));

function figure(o: Partial<BenchmarkFigure>): BenchmarkFigure {
  return {
    institute: "Example Institute A",
    programme: "UG 4-year",
    year: "2024-25",
    metric: "placed",
    value: 100,
    nirf_year: 2026,
    source_url: "https://www.example.test/a.pdf",
    source_file: "data/raw/nirf/a.pdf",
    sha256_of_source: SHA_A,
    page: 1,
    table_ref: "UG table",
    verified_by: "extraction",
    flags: [],
    ...o,
  };
}
const figuresA = [
  figure({}),
  figure({ metric: "graduating", value: 120 }),
  figure({ metric: "median_salary_inr", value: 1_500_000 }),
];
const figuresB = [
  figure({ institute: "Example Institute B", sha256_of_source: SHA_B, source_url: "https://www.example.test/b.pdf" }),
];
const passedFor = (figs: BenchmarkFigure[]): SpotCheck => ({
  sha256_of_source: SHA_A,
  passed: true,
  checked_by: "owner",
  date: "2026-11-26",
  figures_checked: 5,
  figures_sha256: figuresFingerprint(figs),
});
const institutes = {
  "Example Institute A": { city: "Chennai", nirfPage: "https://www.example.test/nirf" },
  "Example Institute B": { city: "Delhi", nirfPage: "https://www.example.test/nirf-b" },
};
const input = (o: Partial<LoadInput> = {}): LoadInput => ({
  cohort,
  benchmarks: [...figuresA, ...figuresB],
  spotChecks: [passedFor(figuresA)],
  institutes,
  ...o,
});

let db: ThrowawayDatabase;
const count = async (sql: string) => (await db.client.query<{ n: number }>(sql)).rows[0]?.n;

beforeAll(async () => {
  db = await migratedDatabase();
});
afterAll(async () => {
  await db?.drop();
});

describe("loadRealData", () => {
  it("loads the cohort under one cohort college and only gated benchmark sources", async () => {
    const result = await loadRealData(db.client, input());
    expect(result).toEqual({ cohortInserted: 3, benchmarkInserted: 3, benchmarkUpdated: 0, blockedSources: 1 });
    expect(await count(`select count(*)::int as n from college where kind = 'DATASET_COHORT'`)).toBe(1);
    expect(await count(`select count(*)::int as n from cohort_record`)).toBe(3);
    // Source B has no spot-check, so neither its college nor its figures are loaded.
    expect(await count(`select count(*)::int as n from college where kind = 'BENCHMARK'`)).toBe(1);
    expect(await count(`select count(*)::int as n from benchmark_figure`)).toBe(3);
    const row = await db.client.query(
      `select c.name, c.city, c.source_url, b.metric, b.value, b.source_sha256, b.verified_by
       from benchmark_figure b join college c on c.id = b.college_id where b.metric = 'MEDIAN_SALARY_INR'`,
    );
    expect(row.rows[0]).toEqual({
      name: "Example Institute A",
      city: "Chennai",
      source_url: "https://www.example.test/nirf",
      metric: "MEDIAN_SALARY_INR",
      value: 1_500_000,
      source_sha256: SHA_A,
      verified_by: "extraction",
    });
  });

  it("writes nothing when run a second time, and says so", async () => {
    const before = await db.client.query(`select id from college order by id`);
    const result = await loadRealData(db.client, input());
    expect(result).toEqual({ cohortInserted: 0, benchmarkInserted: 0, benchmarkUpdated: 0, blockedSources: 1 });
    expect(await count(`select count(*)::int as n from cohort_record`)).toBe(3);
    expect(await count(`select count(*)::int as n from benchmark_figure`)).toBe(3);
    expect((await db.client.query(`select id from college order by id`)).rows).toEqual(before.rows);
  });

  it("updates a figure whose value was corrected and re-checked", async () => {
    const corrected = [figure({ value: 101 }), ...figuresA.slice(1)];
    const result = await loadRealData(
      db.client,
      input({ benchmarks: [...corrected, ...figuresB], spotChecks: [passedFor(corrected)] }),
    );
    expect(result).toMatchObject({ benchmarkInserted: 0, benchmarkUpdated: 1 });
    expect(await count(`select value as n from benchmark_figure where metric = 'PLACED'`)).toBe(101);
  });

  it("refuses to run when a source that is already loaded has become blocked", async () => {
    await expect(loadRealData(db.client, input({ spotChecks: [] }))).rejects.toThrow(/already loaded.*blocked/i);
    expect(await count(`select count(*)::int as n from benchmark_figure`)).toBe(3);
  });

  it("stores no name, email or phone columns for cohort records", async () => {
    const cols = await db.client.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'cohort_record'`,
    );
    expect(cols.rows.length).toBeGreaterThan(0);
    expect(cols.rows.map((c) => c.column_name).filter((c) => /name|email|phone/.test(c))).toEqual([]);
  });

  it("creates no people, companies, jobs, drives, applications or offers", async () => {
    const fresh = await migratedDatabase();
    try {
      await loadRealData(fresh.client, input());
      for (const table of ["profile", "company", "job", "drive", "application", "offer", "application_event"]) {
        const n = (await fresh.client.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]?.n;
        expect(n, table).toBe(0);
      }
    } finally {
      await fresh.drop();
    }
  });

  it("rolls back everything if any row fails", async () => {
    const fresh = await migratedDatabase();
    try {
      const bad = [...cohort, { ...cohort[0]!, sourceRowNo: 9, mbaPercent: 150 }];
      await expect(loadRealData(fresh.client, input({ cohort: bad }))).rejects.toThrow();
      expect((await fresh.client.query(`select count(*)::int as n from college`)).rows[0]?.n).toBe(0);
    } finally {
      await fresh.drop();
    }
  });
});
