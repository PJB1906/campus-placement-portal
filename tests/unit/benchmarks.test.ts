// Benchmark figures: schema, comparison of two independent extractions, and the loading gate (D9).
// Values below are made up; real figures live in data/benchmarks.json.
import { describe, expect, it } from "vitest";
import {
  compareExtractions,
  figuresFingerprint,
  loadableFigures,
  validateBenchmarks,
  type BenchmarkFigure,
  type SpotCheck,
} from "../../scripts/seed/lib/benchmarks";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);

function figure(overrides: Partial<BenchmarkFigure> = {}): BenchmarkFigure {
  return {
    institute: "Example Institute",
    programme: "UG 4-year",
    year: "2024-25",
    metric: "placed",
    value: 100,
    nirf_year: 2026,
    source_url: "https://www.example.test/nirf.pdf",
    source_file: "data/raw/nirf/example/nirf.pdf",
    sha256_of_source: SHA_A,
    page: 1,
    table_ref: "UG [4 Years Program(s)]: Placement & higher studies for previous 3 years",
    verified_by: null,
    flags: [],
    ...overrides,
  };
}

describe("validateBenchmarks", () => {
  it("accepts a well-formed list", () => {
    expect(validateBenchmarks([figure(), figure({ metric: "median_salary_inr", value: 1_500_000 })])).toHaveLength(2);
  });

  it.each([
    ["a missing source_url", { source_url: undefined }],
    ["a non-https source_url", { source_url: "http://www.example.test/x.pdf" }],
    ["a missing year", { year: undefined }],
    ["a badly formed year", { year: "2024" }],
    ["a missing programme", { programme: "" }],
    ["a missing verified_by", { verified_by: undefined }],
    ["an unknown verified_by", { verified_by: "someone" }],
    ["an unknown metric", { metric: "average_salary" }],
    ["a negative value", { value: -1 }],
    ["a fractional value", { value: 1.5 }],
    ["a bad checksum", { sha256_of_source: "xyz" }],
    ["a page of 0", { page: 0 }],
  ])("rejects an entry with %s", (_label, overrides) => {
    const bad = { ...figure(), ...overrides } as Record<string, unknown>;
    for (const [k, v] of Object.entries(overrides)) if (v === undefined) delete bad[k];
    expect(() => validateBenchmarks([figure(), bad])).toThrow(/entry 2/);
  });

  it("rejects duplicates of the same institute, programme, year and metric", () => {
    expect(() => validateBenchmarks([figure(), figure()])).toThrow(/duplicate/);
  });

  it("rejects something that is not a list", () => {
    expect(() => validateBenchmarks({})).toThrow();
  });
});

describe("compareExtractions", () => {
  const key = { institute: "Example Institute", programme: "UG 4-year", year: "2024-25", metric: "placed" as const };

  it("marks figures that both extractions agree on as verified by extraction", () => {
    const [result] = compareExtractions([figure()], [{ ...key, value: 100, page: 1, flags: [] }]);
    expect(result).toMatchObject({ verified_by: "extraction", flags: [] });
  });

  it("leaves a disagreement unverified and flags both values", () => {
    const [result] = compareExtractions([figure()], [{ ...key, value: 101, page: 1, flags: [] }]);
    expect(result?.verified_by).toBeNull();
    expect(result?.flags.join(" ")).toMatch(/disagree.*101/);
  });

  it("leaves a figure unverified when the verifier did not find it or flagged it", () => {
    expect(compareExtractions([figure()], [])[0]?.verified_by).toBeNull();
    expect(compareExtractions([figure()], [])[0]?.flags.join(" ")).toMatch(/not found/);
    const flagged = compareExtractions(
      [figure()],
      [{ ...key, value: 100, page: 1, flags: ["digits and words differ"] }],
    );
    expect(flagged[0]?.verified_by).toBeNull();
    expect(flagged[0]?.flags.join(" ")).toMatch(/digits and words differ/);
  });

  it("never downgrades a figure a person already verified (new disagreements are still flagged)", () => {
    const [result] = compareExtractions(
      [figure({ verified_by: "human" })],
      [{ ...key, value: 101, page: 1, flags: [] }],
    );
    expect(result?.verified_by).toBe("human");
  });
});

describe("loadableFigures (D9 gate)", () => {
  // A passed owner check whose fingerprint matches the given figures of source A.
  const passedFor = (figs: BenchmarkFigure[]): SpotCheck => ({
    sha256_of_source: SHA_A,
    passed: true,
    checked_by: "owner",
    date: "2026-11-26",
    figures_checked: 5,
    figures_sha256: figuresFingerprint(figs.filter((f) => f.sha256_of_source === SHA_A)),
  });

  it("loads a source only when every figure is verified and the owner's spot-check passed", () => {
    const figs = [figure({ verified_by: "extraction" }), figure({ metric: "graduating", verified_by: "human" })];
    expect(loadableFigures(figs, [passedFor(figs)]).load).toHaveLength(2);
  });

  it("blocks a source with any unverified figure, even if spot-checked", () => {
    const figs = [figure({ verified_by: "extraction" }), figure({ metric: "graduating", verified_by: null })];
    const result = loadableFigures(figs, [passedFor(figs)]);
    expect(result.load).toEqual([]);
    expect(result.blocked[0]?.reason).toMatch(/1 figure/);
  });

  it("blocks a source without a passed spot-check", () => {
    const figs = [figure({ verified_by: "extraction" })];
    expect(loadableFigures(figs, []).blocked[0]?.reason).toMatch(/spot-check/);
    expect(loadableFigures(figs, [{ ...passedFor(figs), passed: false }]).load).toEqual([]);
  });

  it("judges each source separately", () => {
    const figs = [
      figure({ verified_by: "extraction" }),
      figure({ sha256_of_source: SHA_B, verified_by: "extraction" }),
    ];
    const result = loadableFigures(figs, [passedFor(figs)]);
    expect(result.load).toHaveLength(1);
    expect(result.blocked.map((b) => b.sha256_of_source)).toEqual([SHA_B]);
  });
});
