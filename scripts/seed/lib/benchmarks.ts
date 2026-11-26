/**
 * NIRF benchmark figures for real institutes (DECISIONS D3, D9).
 *
 * Every figure carries its source file, checksum, page and table. A figure is marked
 * verified_by "agent" only when a second, independent extraction agrees with it; the owner then
 * spot-checks each source. A source's figures are loaded only when every figure is verified AND
 * the owner's spot-check for that source passed. Nothing here marks anything "human": only the
 * owner does that, by editing data/benchmarks.json after checking the PDF.
 */

export const METRICS = ["graduating", "placed", "median_salary_inr"] as const;
export type Metric = (typeof METRICS)[number];
export type VerifiedBy = null | "agent" | "human";

export type BenchmarkFigure = {
  institute: string;
  programme: string;
  /** Graduating academic year, e.g. "2024-25". */
  year: string;
  metric: Metric;
  value: number;
  /** The NIRF ranking edition the data was submitted for. */
  nirf_year: number;
  source_url: string;
  source_file: string;
  sha256_of_source: string;
  page: number;
  table_ref: string;
  verified_by: VerifiedBy;
  flags: string[];
};

export type VerifierFigure = {
  institute: string;
  programme: string;
  year: string;
  metric: Metric;
  value: number | null;
  page: number | null;
  flags: string[];
};

export type SpotCheck = {
  sha256_of_source: string;
  passed: boolean;
  checked_by: "owner";
  date: string;
  figures_checked: number;
};

const keyOf = (f: { institute: string; programme: string; year: string; metric: string }) =>
  `${f.institute} | ${f.programme} | ${f.year} | ${f.metric}`;

function problemsWith(e: Record<string, unknown>): string[] {
  const p: string[] = [];
  const str = (k: string) => typeof e[k] === "string" && (e[k] as string).trim() !== "";
  if (!str("institute")) p.push("institute is missing");
  if (!str("programme")) p.push("programme is missing");
  if (typeof e.year !== "string" || !/^\d{4}-\d{2}$/.test(e.year)) p.push("year must look like 2024-25");
  if (!METRICS.includes(e.metric as Metric)) p.push(`metric must be one of ${METRICS.join(", ")}`);
  if (!Number.isInteger(e.value) || (e.value as number) < 0) p.push("value must be a whole number, 0 or more");
  if (!Number.isInteger(e.nirf_year)) p.push("nirf_year must be a year");
  if (typeof e.source_url !== "string" || !e.source_url.startsWith("https://")) p.push("source_url must be https");
  if (!str("source_file")) p.push("source_file is missing");
  if (typeof e.sha256_of_source !== "string" || !/^[0-9a-f]{64}$/.test(e.sha256_of_source)) {
    p.push("sha256_of_source must be 64 hex characters");
  }
  if (!Number.isInteger(e.page) || (e.page as number) < 1) p.push("page must be 1 or more");
  if (!str("table_ref")) p.push("table_ref is missing");
  if (!("verified_by" in e) || ![null, "agent", "human"].includes(e.verified_by as string | null)) {
    p.push('verified_by must be null, "agent" or "human"');
  }
  if (!Array.isArray(e.flags)) p.push("flags must be a list");
  return p;
}

/** Throws with every problem found; returns the typed list when it is valid. */
export function validateBenchmarks(json: unknown): BenchmarkFigure[] {
  if (!Array.isArray(json)) throw new Error("benchmarks must be a JSON list");
  const problems: string[] = [];
  const seen = new Set<string>();
  json.forEach((entry, i) => {
    if (typeof entry !== "object" || entry === null) {
      problems.push(`entry ${i + 1}: not an object`);
      return;
    }
    for (const p of problemsWith(entry as Record<string, unknown>)) problems.push(`entry ${i + 1}: ${p}`);
    const key = keyOf(entry as BenchmarkFigure);
    if (seen.has(key)) problems.push(`entry ${i + 1}: duplicate of ${key}`);
    seen.add(key);
  });
  if (problems.length > 0) throw new Error(`invalid benchmarks:\n${problems.join("\n")}`);
  return json as BenchmarkFigure[];
}

/** Marks figures both extractions agree on as "agent"; everything else stays unverified with a flag. */
export function compareExtractions(mine: BenchmarkFigure[], theirs: VerifierFigure[]): BenchmarkFigure[] {
  const byKey = new Map(theirs.map((t) => [keyOf(t), t]));
  return mine.map((f) => {
    if (f.verified_by === "human") return f; // a person's check is never overwritten
    const other = byKey.get(keyOf(f));
    const flags = f.flags.filter((x) => !x.startsWith("verifier:"));
    if (!other || other.value === null) {
      return { ...f, verified_by: null, flags: [...flags, "verifier: not found by the independent extraction"] };
    }
    if (other.flags.length > 0) {
      return { ...f, verified_by: null, flags: [...flags, ...other.flags.map((x) => `verifier: ${x}`)] };
    }
    if (other.value !== f.value) {
      return { ...f, verified_by: null, flags: [...flags, `verifier: disagrees, found ${other.value}`] };
    }
    return { ...f, verified_by: f.verified_by ?? "agent", flags };
  });
}

/** D9: a source loads only if every figure is verified and the owner's spot-check for it passed. */
export function loadableFigures(
  figures: BenchmarkFigure[],
  spotChecks: SpotCheck[],
): { load: BenchmarkFigure[]; blocked: { sha256_of_source: string; reason: string }[] } {
  const bySource = new Map<string, BenchmarkFigure[]>();
  for (const f of figures) bySource.set(f.sha256_of_source, [...(bySource.get(f.sha256_of_source) ?? []), f]);
  const load: BenchmarkFigure[] = [];
  const blocked: { sha256_of_source: string; reason: string }[] = [];
  for (const [sha, figs] of bySource) {
    const unverified = figs.filter((f) => f.verified_by === null).length;
    const check = spotChecks.find((s) => s.sha256_of_source === sha);
    if (unverified > 0) blocked.push({ sha256_of_source: sha, reason: `${unverified} figure(s) not verified` });
    else if (!check?.passed) blocked.push({ sha256_of_source: sha, reason: "no passed owner spot-check" });
    else load.push(...figs);
  }
  return { load, blocked };
}
