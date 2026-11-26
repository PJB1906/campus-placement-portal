// The committed benchmark figures must point at the pinned NIRF files, and pass validation.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateBenchmarks } from "../../scripts/seed/lib/benchmarks";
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

  it("loads each NIRF file only from its own institute's https host", () => {
    for (const f of NIRF_FILES) {
      expect(f.url.startsWith("https://")).toBe(true);
      expect(nirfHost(f)).toEqual([new URL(f.url).hostname]);
      expect(f.path.startsWith("data/raw/nirf/")).toBe(true);
    }
  });
});
