// The public Benchmarks page's data (PR 6.3, D21): NIRF figures grouped by institute, programme and
// year, each with its source, and a summary of the anonymised dataset cohort. The institutes, figures
// and cohort here are made up (synthetic names, not real colleges), so no real college carries an
// invented number.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

const { cohortSummary, listBenchmarks, safeLink } = await import("@/lib/benchmarks-view");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const SOURCE = "https://example.test/nirf/2026.pdf";

async function institute(name: string, verifiedBy = "extraction"): Promise<string> {
  const college = await prisma.college.create({
    data: { name, city: "Testville", kind: "BENCHMARK", sourceUrl: SOURCE },
  });
  const figure = (
    programme: string,
    year: string,
    metric: "GRADUATING" | "PLACED" | "MEDIAN_SALARY_INR",
    value: number,
  ) =>
    prisma.benchmarkFigure.create({
      data: {
        collegeId: college.id,
        programme,
        year,
        metric,
        value,
        nirfYear: 2026,
        sourceUrl: SOURCE,
        sourceSha256: "0".repeat(64),
        page: 3,
        tableRef: `${programme}: placement table`,
        verifiedBy,
      },
    });
  await figure("UG 4-year", "2023-24", "GRADUATING", 400);
  await figure("UG 4-year", "2023-24", "PLACED", 300);
  await figure("UG 4-year", "2023-24", "MEDIAN_SALARY_INR", 1200000);
  await figure("UG 4-year", "2022-23", "GRADUATING", 380);
  await figure("UG 4-year", "2022-23", "PLACED", 290);
  await figure("PG 2-year", "2023-24", "PLACED", 90);
  return college.id;
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

describe("listBenchmarks", () => {
  it("is empty when no figures are loaded", async () => {
    expect(await listBenchmarks(prisma)).toEqual([]);
  });

  it("groups figures by institute, programme and year, newest year first, each row with its source", async () => {
    await institute("Example Institute of Testing");
    await institute("Another Example Institute", "human");
    // A demo college never appears, even with a figure attached to it.
    const demo = await prisma.college.create({
      data: {
        name: "Demo College",
        city: "Pune",
        kind: "DEMO",
        ownerAuthUserId: "00000000-0000-4000-8000-000000000001",
      },
    });
    await prisma.benchmarkFigure.create({
      data: {
        collegeId: demo.id,
        programme: "UG 4-year",
        year: "2023-24",
        metric: "PLACED",
        value: 1,
        nirfYear: 2026,
        sourceUrl: SOURCE,
        sourceSha256: "0".repeat(64),
        page: 1,
        tableRef: "made up",
        verifiedBy: "extraction",
      },
    });

    const list = await listBenchmarks(prisma);
    expect(list.map((i) => [i.institute, i.checkedByPerson])).toEqual([
      ["Another Example Institute", true],
      ["Example Institute of Testing", false],
    ]);
    const testing = list[1]!;
    expect(testing.programmes.map((p) => p.programme)).toEqual(["PG 2-year", "UG 4-year"]);
    expect(testing.programmes[1]!.years).toEqual([
      {
        year: "2023-24",
        graduating: 400,
        placed: 300,
        medianSalary: 1200000,
        sources: [{ url: SOURCE, nirfYear: 2026, page: 3, tableRef: "UG 4-year: placement table" }],
      },
      {
        year: "2022-23",
        graduating: 380,
        placed: 290,
        medianSalary: null,
        sources: [{ url: SOURCE, nirfYear: 2026, page: 3, tableRef: "UG 4-year: placement table" }],
      },
    ]);
    // A figure that was not published stays empty: no rate or value is worked out for it.
    expect(testing.programmes[0]!.years).toEqual([
      expect.objectContaining({ year: "2023-24", graduating: null, placed: 90, medianSalary: null }),
    ]);
  });
});

describe("checked by a person", () => {
  it("is claimed only when every figure of the institute was checked by a person", async () => {
    const mixed = await institute("Mixed Example Institute", "human");
    await prisma.benchmarkFigure.updateMany({
      where: { collegeId: mixed, year: "2022-23" },
      data: { verifiedBy: "extraction" },
    });
    const list = await listBenchmarks(prisma);
    expect(list.find((i) => i.institute === "Mixed Example Institute")?.checkedByPerson).toBe(false);
  });
});

describe("safeLink", () => {
  it("lets only https links through", () => {
    expect(safeLink("https://example.test/a.pdf")).toBe("https://example.test/a.pdf");
    expect(safeLink("http://example.test/a.pdf")).toBeNull();
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink("data:text/html,hi")).toBeNull();
    expect(safeLink(null)).toBeNull();
  });
});

describe("cohortSummary", () => {
  it("is null when the cohort is not loaded", async () => {
    expect(await cohortSummary(prisma)).toBeNull();
  });

  it("reads only the dataset cohort's college, not another college that has records", async () => {
    // A demo college holding cohort-like records must never be summarised as the cohort.
    const demo = await prisma.college.create({
      data: {
        name: "Another Demo College",
        city: "Pune",
        kind: "DEMO",
        ownerAuthUserId: "00000000-0000-4000-8000-000000000002",
      },
    });
    await prisma.cohortRecord.create({
      data: {
        collegeId: demo.id,
        sourceRowNo: 999,
        gender: "M",
        sscPercent: 60,
        sscBoard: "Central",
        hscPercent: 60,
        hscBoard: "Central",
        hscStream: "Science",
        degreePercent: 60,
        degreeType: "Sci&Tech",
        workExperience: false,
        etestPercent: 60,
        specialisation: "Mkt&Fin",
        mbaPercent: 60,
        placed: true,
        salary: 900000,
      },
    });
    expect(await cohortSummary(prisma)).toBeNull();
    await prisma.cohortRecord.deleteMany({ where: { collegeId: demo.id } });
  });

  it("summarises the anonymised cohort under its dataset name, never a college's", async () => {
    const college = await prisma.college.create({
      data: {
        name: "Example dataset (anonymised cohort)",
        city: "Not stated",
        kind: "DATASET_COHORT",
        sourceUrl: "https://example.test/dataset",
      },
    });
    const row = (n: number, placed: boolean, salary: number | null) =>
      prisma.cohortRecord.create({
        data: {
          collegeId: college.id,
          sourceRowNo: n,
          gender: "F",
          sscPercent: 70,
          sscBoard: "Central",
          hscPercent: 70,
          hscBoard: "Central",
          hscStream: "Science",
          degreePercent: 70,
          degreeType: "Sci&Tech",
          workExperience: false,
          etestPercent: 70,
          specialisation: "Mkt&Fin",
          mbaPercent: 70,
          placed,
          salary,
        },
      });
    await row(1, true, 300000);
    await row(2, true, 500000);
    await row(3, true, 200000);
    await row(4, false, null);

    expect(await cohortSummary(prisma)).toEqual({
      name: "Example dataset (anonymised cohort)",
      sourceUrl: "https://example.test/dataset",
      records: 4,
      placed: 3,
      rate: 75,
      medianSalary: 300000,
    });
  });
});
