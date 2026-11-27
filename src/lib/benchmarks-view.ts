/**
 * Data for the public Benchmarks page (PR 6.3, D9, D14, D21). Only real, sourced figures are shown:
 * the NIRF figures under each real institute (colleges of kind BENCHMARK), and a summary of the
 * anonymised dataset cohort under its dataset name (kind DATASET_COHORT), never a college's name.
 * Demo colleges are never read here. Nothing is worked out for a figure that was not published.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import { packageStats, placementRate } from "@/lib/report-math";

export type BenchmarkSource = { url: string; nirfYear: number; page: number; tableRef: string };

export type BenchmarkYear = {
  year: string;
  graduating: number | null;
  placed: number | null;
  medianSalary: number | null;
  /** Where this row's figures come from; usually one table. */
  sources: BenchmarkSource[];
};

export type BenchmarkInstitute = {
  institute: string;
  /** True only when every figure of the institute is marked as checked by a person ("human"). */
  checkedByPerson: boolean;
  /** Sorted by name; years newest first. */
  programmes: { programme: string; years: BenchmarkYear[] }[];
};

/** Only https links reach the page; anything else is shown as plain text (D21). */
export function safeLink(url: string | null): string | null {
  return url !== null && url.startsWith("https://") ? url : null;
}

const METRIC_FIELD = { GRADUATING: "graduating", PLACED: "placed", MEDIAN_SALARY_INR: "medianSalary" } as const;

/** The NIRF figures of every benchmark institute, sorted by institute name. */
export async function listBenchmarks(db: PrismaClient): Promise<BenchmarkInstitute[]> {
  const colleges = await db.college.findMany({
    where: { kind: "BENCHMARK" },
    select: {
      name: true,
      benchmarkFigures: {
        select: {
          programme: true,
          year: true,
          metric: true,
          value: true,
          sourceUrl: true,
          nirfYear: true,
          page: true,
          tableRef: true,
          verifiedBy: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });

  return colleges
    .filter((c) => c.benchmarkFigures.length > 0)
    .map((c) => {
      const programmes = new Map<string, Map<string, BenchmarkYear>>();
      for (const f of c.benchmarkFigures) {
        const years = programmes.get(f.programme) ?? new Map<string, BenchmarkYear>();
        const row = years.get(f.year) ?? {
          year: f.year,
          graduating: null,
          placed: null,
          medianSalary: null,
          sources: [],
        };
        row[METRIC_FIELD[f.metric]] = f.value;
        const source = { url: f.sourceUrl, nirfYear: f.nirfYear, page: f.page, tableRef: f.tableRef };
        if (!row.sources.some((s) => JSON.stringify(s) === JSON.stringify(source))) row.sources.push(source);
        years.set(f.year, row);
        programmes.set(f.programme, years);
      }
      return {
        institute: c.name,
        checkedByPerson: c.benchmarkFigures.every((f) => f.verifiedBy === "human"),
        programmes: [...programmes.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([programme, years]) => ({
            programme,
            years: [...years.values()].sort((a, b) => b.year.localeCompare(a.year)),
          })),
      };
    });
}

export type CohortSummary = {
  name: string;
  sourceUrl: string | null;
  records: number;
  placed: number;
  rate: number | null;
  /** Median salary of the placed records, INR a year. */
  medianSalary: number | null;
};

/** The anonymised dataset cohort, under its dataset name; null when it is not loaded. */
export async function cohortSummary(db: PrismaClient): Promise<CohortSummary | null> {
  const college = await db.college.findFirst({
    where: { kind: "DATASET_COHORT" },
    select: { name: true, sourceUrl: true, cohortRecords: { select: { placed: true, salary: true } } },
  });
  if (!college || college.cohortRecords.length === 0) return null;
  const placed = college.cohortRecords.filter((r) => r.placed);
  const salaries = placed.flatMap((r) => (r.salary === null ? [] : [r.salary.toNumber()]));
  return {
    name: college.name,
    sourceUrl: college.sourceUrl,
    records: college.cohortRecords.length,
    placed: placed.length,
    rate: placementRate(placed.length, college.cohortRecords.length),
    medianSalary: packageStats(salaries)?.median ?? null,
  };
}
