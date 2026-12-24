// The committed benchmark figures must point at the pinned NIRF files, and pass validation.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadableFigures, validateBenchmarks, validateSpotChecks } from "../../scripts/seed/lib/benchmarks";
import { NIRF_FILES, nirfHost } from "../../scripts/seed/lib/sources";

const figures = validateBenchmarks(JSON.parse(readFileSync("data/benchmarks.json", "utf8")));

describe("data/benchmarks.json", () => {
  it("cites only pinned NIRF files, with matching URL, path, checksum, institute and edition", () => {
    for (const f of figures) {
      const file = NIRF_FILES.find((n) => n.sha256 === f.sha256_of_source);
      expect(file, `${f.institute} ${f.year} ${f.metric}`).toBeDefined();
      expect(f).toMatchObject({
        source_url: file?.url,
        source_file: file?.path,
        institute: file?.institute,
        nirf_year: file?.nirfYear,
      });
    }
  });

  it("has graduating, placed and median salary for every programme and year, with placed <= graduating", () => {
    const groups = new Map<string, Record<string, number>>();
    for (const f of figures) {
      const key = `${f.institute}|${f.programme}|${f.year}`;
      groups.set(key, { ...groups.get(key), [f.metric]: f.value });
    }
    for (const [key, m] of groups) {
      expect(Object.keys(m).sort(), key).toEqual(["graduating", "median_salary_inr", "placed"]);
      expect(m.placed ?? Infinity, key).toBeLessThanOrEqual(m.graduating ?? -1);
    }
  });

  it("pins each NIRF file to its institute's official host", () => {
    expect(Object.fromEntries(NIRF_FILES.map((f) => [f.id, nirfHost(f)]))).toEqual({
      "nirf-iit-madras-2026": ["www.iitm.ac.in"],
      "nirf-iim-lucknow-2026": ["iiml.ac.in"],
      "nirf-nit-delhi-2024": ["media.nitdelhi.ac.in"],
    });
    for (const f of NIRF_FILES) {
      expect(f.url.startsWith("https://")).toBe(true);
      expect(f.path.startsWith("data/raw/nirf/")).toBe(true);
    }
  });

  it("refuses a NIRF file whose URL was moved to another host without changing its pin", () => {
    const first = NIRF_FILES[0];
    if (!first) throw new Error("no NIRF files");
    expect(() => nirfHost({ ...first, url: "https://mirror.example.test/x.pdf" })).toThrow(/pinned host/);
  });

  it("passes the strict validator that ties every figure to a pinned file", () => {
    const pinned = NIRF_FILES.map((f) => ({ ...f, sha256: f.sha256 }));
    expect(validateBenchmarks(JSON.parse(readFileSync("data/benchmarks.json", "utf8")), pinned)).toHaveLength(45);
  });

  it("has a spot-check file that passes strict validation", () => {
    const json = JSON.parse(readFileSync("data/benchmarks.spotcheck.json", "utf8"));
    expect(() =>
      validateSpotChecks(
        json,
        NIRF_FILES.map((f) => f.sha256),
      ),
    ).not.toThrow();
  });

  it("passes the loading gate as committed, so every figure is still the one that was spot-checked", () => {
    const checks = validateSpotChecks(
      JSON.parse(readFileSync("data/benchmarks.spotcheck.json", "utf8")),
      NIRF_FILES.map((f) => f.sha256),
    );
    const { load, blocked } = loadableFigures(figures, checks);
    expect(blocked).toEqual([]);
    expect(load).toHaveLength(45);
  });
});
