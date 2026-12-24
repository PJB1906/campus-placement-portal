// Review cases for the benchmark gate (D9): strict spot-check records, figure fingerprints,
// recording the owner's check, pinned-file ties, and stricter keys and years. Values are made up.
import { describe, expect, it } from "vitest";
import {
  compareExtractions,
  figuresFingerprint,
  loadableFigures,
  recordSpotCheck,
  validateBenchmarks,
  validateSpotChecks,
  validateVerifierFigures,
  type BenchmarkFigure,
} from "../../scripts/seed/lib/benchmarks";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const PINNED = [
  {
    sha256: SHA_A,
    url: "https://www.example.test/a.pdf",
    path: "data/raw/nirf/a.pdf",
    institute: "Example A",
    nirfYear: 2026,
  },
];

function figure(overrides: Partial<BenchmarkFigure> = {}): BenchmarkFigure {
  return {
    institute: "Example A",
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
    ...overrides,
  };
}

const check = (figs: BenchmarkFigure[], overrides: Record<string, unknown> = {}) => ({
  sha256_of_source: SHA_A,
  passed: true,
  checked_by: "owner",
  date: "2026-11-26",
  figures_checked: 6,
  figures_sha256: figuresFingerprint(figs.filter((f) => f.sha256_of_source === SHA_A)),
  ...overrides,
});

describe("validateSpotChecks", () => {
  const figs = [figure()];

  it("accepts a well-formed record", () => {
    expect(validateSpotChecks([check(figs)], [SHA_A])).toHaveLength(1);
  });

  it.each([
    ["passed given as a string", { passed: "false" }],
    ["passed given as a string 'true'", { passed: "true" }],
    ["someone other than the owner", { checked_by: "someone else" }],
    ["fewer than 5 figures checked", { figures_checked: 4 }],
    ["a bad date", { date: "26/11/2026" }],
    ["an unknown source", { sha256_of_source: SHA_B }],
    ["a missing fingerprint", { figures_sha256: undefined }],
  ])("rejects %s", (_label, overrides) => {
    const bad = check(figs, overrides) as Record<string, unknown>;
    for (const [k, v] of Object.entries(overrides)) if (v === undefined) delete bad[k];
    expect(() => validateSpotChecks([bad], [SHA_A])).toThrow();
  });

  it("rejects two records for the same source", () => {
    expect(() => validateSpotChecks([check(figs), check(figs, { passed: false })], [SHA_A])).toThrow(/more than one/);
  });
});

describe("loadableFigures with fingerprints", () => {
  it("blocks a source whose figures changed after the spot-check", () => {
    const figs = [figure()];
    const record = validateSpotChecks([check(figs)], [SHA_A]);
    expect(loadableFigures(figs, record).load).toHaveLength(1);
    const edited = [figure({ value: 101 })];
    expect(loadableFigures(edited, record).blocked[0]?.reason).toMatch(/changed since/);
  });
});

describe("recordSpotCheck", () => {
  const figs = [
    figure(),
    figure({ metric: "graduating", verified_by: null, flags: ["verifier: row split across pages"] }),
  ];

  it("on a pass with confirmed flagged figures, marks those as human and records a matching fingerprint", () => {
    const { figures, check: rec } = recordSpotCheck(figs, SHA_A, {
      passed: true,
      figuresChecked: 6,
      date: "2026-11-26",
      confirmFlagged: true,
    });
    expect(figures.map((f) => f.verified_by)).toEqual(["extraction", "human"]);
    expect(rec).toMatchObject({ passed: true, checked_by: "owner", figures_sha256: figuresFingerprint(figures) });
    expect(loadableFigures(figures, [rec]).load).toHaveLength(2);
  });

  it("on a pass without confirming flagged figures, leaves them unverified, so the source stays blocked", () => {
    const { figures, check: rec } = recordSpotCheck(figs, SHA_A, {
      passed: true,
      figuresChecked: 6,
      date: "2026-11-26",
      confirmFlagged: false,
    });
    expect(figures[1]?.verified_by).toBeNull();
    expect(loadableFigures(figures, [rec]).load).toEqual([]);
  });

  it("on a fail, sends every figure of that source back to unverified", () => {
    const other = figure({ sha256_of_source: SHA_B });
    const { figures } = recordSpotCheck([...figs, other], SHA_A, {
      passed: false,
      figuresChecked: 6,
      date: "2026-11-26",
      confirmFlagged: false,
    });
    expect(
      figures.slice(0, 2).every((f) => f.verified_by === null && f.flags.includes("owner spot-check failed")),
    ).toBe(true);
    expect(figures[2]?.verified_by).toBe("extraction");
  });
});

describe("compareExtractions: human figures and flag clearing", () => {
  const key = { institute: "Example A", programme: "UG 4-year", year: "2024-25", metric: "placed" as const };

  it("keeps a human check but still flags a new disagreement", () => {
    const [result] = compareExtractions(
      [figure({ verified_by: "human" })],
      [{ ...key, value: 101, page: 1, flags: [] }],
    );
    expect(result?.verified_by).toBe("human");
    expect(result?.flags.join(" ")).toMatch(/disagrees.*101/);
  });

  it("clears old verifier flags on agreement but keeps other flags", () => {
    const old = figure({ verified_by: null, flags: ["verifier: disagrees, found 99", "owner note"] });
    const [result] = compareExtractions([old], [{ ...key, value: 100, page: 1, flags: [] }]);
    expect(result).toMatchObject({ verified_by: "extraction", flags: ["owner note"] });
  });
});

describe("validateBenchmarks: pinned files, keys and years", () => {
  it("rejects a figure that cites a file that is not pinned, or whose URL does not match the pin", () => {
    expect(() => validateBenchmarks([figure({ sha256_of_source: SHA_B })], PINNED)).toThrow(/not a pinned/);
    expect(() => validateBenchmarks([figure({ source_url: "https://mirror.example.test/a.pdf" })], PINNED)).toThrow(
      /does not match/,
    );
    expect(validateBenchmarks([figure()], PINNED)).toHaveLength(1);
  });

  it("treats the same year from two NIRF editions as different figures", () => {
    expect(validateBenchmarks([figure(), figure({ nirf_year: 2025 })])).toHaveLength(2);
  });

  it.each(["2024-99", "2024-24", "1999-00x"])("rejects the year %s", (year) => {
    expect(() => validateBenchmarks([figure({ year })])).toThrow(/year/);
  });

  it("accepts a year across a century boundary", () => {
    expect(validateBenchmarks([figure({ year: "2099-00" })])).toHaveLength(1);
  });

  it.each([
    ["institute", { institute: "" }],
    ["source_file", { source_file: "" }],
    ["table_ref", { table_ref: "" }],
    ["nirf_year", { nirf_year: 2026.5 }],
    ["flags", { flags: "none" }],
  ])("rejects a missing or bad %s", (field, overrides) => {
    expect(() => validateBenchmarks([{ ...figure(), ...overrides }])).toThrow(new RegExp(field));
  });
});

describe("validateVerifierFigures", () => {
  it("rejects an entry without flags or with a string value", () => {
    const ok = {
      institute: "Example A",
      programme: "UG 4-year",
      year: "2024-25",
      metric: "placed",
      value: 1,
      page: 1,
      flags: [],
    };
    expect(validateVerifierFigures([ok])).toHaveLength(1);
    expect(() => validateVerifierFigures([{ ...ok, flags: undefined }])).toThrow();
    expect(() => validateVerifierFigures([{ ...ok, value: "1" }])).toThrow();
  });
});

describe("recordSpotCheck delegated by the owner", () => {
  const figs = [
    figure(),
    figure({ metric: "graduating", verified_by: null, flags: ["verifier: row split across pages"] }),
  ];

  it("records a delegated check as such and never marks figures human", () => {
    const { figures, check: rec } = recordSpotCheck(figs, SHA_A, {
      passed: true,
      figuresChecked: 15,
      date: "2026-11-26",
      confirmFlagged: true,
      checkedBy: "machine check, delegated by owner",
    });
    expect(rec.checked_by).toBe("machine check, delegated by owner");
    expect(figures.map((f) => f.verified_by)).toEqual(["extraction", "extraction"]);
    expect(figures[1]?.flags).toContain(
      "confirmed against the PDF by a separate machine check, on the owner's instruction",
    );
    expect(loadableFigures(figures, [rec]).load).toHaveLength(2);
  });

  it("accepts a delegated record in the spot-check file but nothing else besides the owner", () => {
    const rec = { ...check(figs), checked_by: "machine check, delegated by owner" };
    expect(validateSpotChecks([rec], [SHA_A])).toHaveLength(1);
    expect(() => validateSpotChecks([{ ...rec, checked_by: "someone else" }], [SHA_A])).toThrow();
  });
});
