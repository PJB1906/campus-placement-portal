/**
 * NIRF benchmark figures for real institutes (DECISIONS D3, D9).
 *
 * Every figure carries its source file, checksum, page and table. A figure is marked
 * verified_by "extraction" only when a second, independent extraction agrees with it. The owner then
 * spot-checks each source against the PDF; recordSpotCheck() records that result (run only on the
 * owner's explicit word) and may mark figures the owner confirmed as "human". A source may be
 * loaded only when every figure is verified AND a passed owner spot-check exists whose fingerprint
 * still matches that source's figures. Nothing is loaded into the database by this module.
 */
import { createHash } from "node:crypto";
import { z } from "zod";

export const METRICS = ["graduating", "placed", "median_salary_inr"] as const;
export type Metric = (typeof METRICS)[number];
export type VerifiedBy = null | "extraction" | "human";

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

/** A pinned source file a figure must point at (see NIRF_FILES in sources.ts). */
export type PinnedFile = { sha256: string; url: string; path: string; institute: string; nirfYear: number };

const HEX64 = /^[0-9a-f]{64}$/;

const VerifierFigureSchema = z.object({
  institute: z.string().min(1),
  programme: z.string().min(1),
  year: z.string(),
  metric: z.enum(METRICS),
  value: z.number().int().nonnegative().nullable(),
  page: z.number().int().positive().nullable(),
  flags: z.array(z.string()),
});
export type VerifierFigure = z.infer<typeof VerifierFigureSchema>;

const SpotCheckSchema = z.object({
  sha256_of_source: z.string().regex(HEX64),
  passed: z.boolean(),
  // "machine check, delegated by owner": the owner had it done by a third reading of the PDFs, not by a person (D9).
  checked_by: z.enum(["owner", "machine check, delegated by owner"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  figures_checked: z.number().int().min(5),
  /** Fingerprint of the source's figures at the time of the check; editing them re-blocks the source. */
  figures_sha256: z.string().regex(HEX64),
});
export type SpotCheck = z.infer<typeof SpotCheckSchema>;

const DELEGATED_NOTE = "confirmed against the PDF by a separate machine check, on the owner's instruction";

const keyOf = (f: { institute: string; programme: string; year: string; metric: string; nirf_year?: number }) =>
  `${f.institute} | ${f.programme} | ${f.year} | ${f.metric}${f.nirf_year === undefined ? "" : ` | NIRF ${f.nirf_year}`}`;

/** "2024-25": the second part must be the year after the first. */
function isAcademicYear(v: unknown): boolean {
  const m = typeof v === "string" ? /^(\d{4})-(\d{2})$/.exec(v) : null;
  return m !== null && (Number(m[1]) + 1) % 100 === Number(m[2]);
}

function problemsWith(e: Record<string, unknown>, pinned?: PinnedFile[]): string[] {
  const p: string[] = [];
  const str = (k: string) => typeof e[k] === "string" && (e[k] as string).trim() !== "";
  if (!str("institute")) p.push("institute is missing");
  if (!str("programme")) p.push("programme is missing");
  if (!isAcademicYear(e.year)) p.push("year must look like 2024-25");
  if (!METRICS.includes(e.metric as Metric)) p.push(`metric must be one of ${METRICS.join(", ")}`);
  if (!Number.isInteger(e.value) || (e.value as number) < 0) p.push("value must be a whole number, 0 or more");
  if (!Number.isInteger(e.nirf_year)) p.push("nirf_year must be a year");
  if (typeof e.source_url !== "string" || !e.source_url.startsWith("https://")) p.push("source_url must be https");
  if (!str("source_file")) p.push("source_file is missing");
  if (typeof e.sha256_of_source !== "string" || !HEX64.test(e.sha256_of_source)) {
    p.push("sha256_of_source must be 64 hex characters");
  }
  if (!Number.isInteger(e.page) || (e.page as number) < 1) p.push("page must be 1 or more");
  if (!str("table_ref")) p.push("table_ref is missing");
  if (!("verified_by" in e) || ![null, "extraction", "human"].includes(e.verified_by as string | null)) {
    p.push('verified_by must be null, "extraction" or "human"');
  }
  if (!Array.isArray(e.flags)) p.push("flags must be a list");
  if (pinned) {
    const file = pinned.find((f) => f.sha256 === e.sha256_of_source);
    if (!file) p.push("sha256_of_source is not a pinned source file");
    else if (
      file.url !== e.source_url ||
      file.path !== e.source_file ||
      file.institute !== e.institute ||
      file.nirfYear !== e.nirf_year
    ) {
      p.push("source_url, source_file, institute or nirf_year does not match the pinned file");
    }
  }
  return p;
}

/**
 * Throws with every problem found; returns the typed list when it is valid. Pass the pinned files
 * to also require that every figure cites one of them exactly.
 */
export function validateBenchmarks(json: unknown, pinned?: PinnedFile[]): BenchmarkFigure[] {
  if (!Array.isArray(json)) throw new Error("benchmarks must be a JSON list");
  const problems: string[] = [];
  const seen = new Set<string>();
  json.forEach((entry, i) => {
    if (typeof entry !== "object" || entry === null) {
      problems.push(`entry ${i + 1}: not an object`);
      return;
    }
    for (const p of problemsWith(entry as Record<string, unknown>, pinned)) problems.push(`entry ${i + 1}: ${p}`);
    const key = keyOf(entry as BenchmarkFigure);
    if (seen.has(key)) problems.push(`entry ${i + 1}: duplicate of ${key}`);
    seen.add(key);
  });
  if (problems.length > 0) throw new Error(`invalid benchmarks:\n${problems.join("\n")}`);
  return json as BenchmarkFigure[];
}

export function validateVerifierFigures(json: unknown): VerifierFigure[] {
  return z.array(VerifierFigureSchema).parse(json);
}

/** Strictly validates the owner's spot-check records; one record per known source. */
export function validateSpotChecks(json: unknown, knownSources: string[]): SpotCheck[] {
  const checks = z.array(SpotCheckSchema).parse(json);
  const seen = new Set<string>();
  for (const c of checks) {
    if (!knownSources.includes(c.sha256_of_source))
      throw new Error(`spot-check for an unknown source ${c.sha256_of_source}`);
    if (seen.has(c.sha256_of_source)) throw new Error(`more than one spot-check for source ${c.sha256_of_source}`);
    seen.add(c.sha256_of_source);
  }
  return checks;
}

/** sha256 over one source's figures (key, value, verification), independent of order. */
export function figuresFingerprint(figures: BenchmarkFigure[]): string {
  const lines = figures.map((f) => `${keyOf(f)} = ${f.value} [${f.verified_by ?? "unverified"}]`).sort();
  return createHash("sha256").update(lines.join("\n")).digest("hex");
}

/**
 * Applies a second, independent extraction. Agreement marks a figure "extraction"; any disagreement,
 * missing value or verifier note leaves it unverified with a "verifier:" flag. A figure the owner
 * already marked "human" keeps that mark, but new verifier notes are still added so they are seen.
 */
export function compareExtractions(mine: BenchmarkFigure[], theirs: VerifierFigure[]): BenchmarkFigure[] {
  const byKey = new Map(theirs.map((t) => [keyOf(t), t]));
  return mine.map((f) => {
    const other = byKey.get(keyOf({ ...f, nirf_year: undefined }));
    const flags = f.flags.filter((x) => !x.startsWith("verifier:"));
    let notes: string[] = [];
    if (!other || other.value === null) notes = ["verifier: not found by the independent extraction"];
    else if (other.value !== f.value) notes = [`verifier: disagrees, found ${other.value}`];
    else notes = other.flags.map((x) => `verifier: ${x}`);
    if (f.verified_by === "human") return { ...f, flags: [...flags, ...notes] };
    return { ...f, verified_by: notes.length > 0 ? null : "extraction", flags: [...flags, ...notes] };
  });
}

/**
 * Records the owner's spot-check of one source. On a pass with confirmFlagged, figures still
 * unverified for that source are marked "human" (the owner checked every flagged figure). On a
 * fail, every figure of that source goes back to unverified (PLAN: a wrong sample resets the source).
 * The returned record carries a fingerprint of the source's figures after these changes.
 */
export function recordSpotCheck(
  figures: BenchmarkFigure[],
  source: string,
  result: {
    passed: boolean;
    figuresChecked: number;
    date: string;
    confirmFlagged: boolean;
    checkedBy?: SpotCheck["checked_by"];
  },
): { figures: BenchmarkFigure[]; check: SpotCheck } {
  const checkedBy = result.checkedBy ?? "owner";
  const delegated = checkedBy !== "owner";
  const updated = figures.map((f) => {
    if (f.sha256_of_source !== source) return f;
    if (!result.passed) {
      return {
        ...f,
        verified_by: null,
        flags: [...f.flags.filter((x) => x !== "owner spot-check failed"), "owner spot-check failed"],
      };
    }
    if (result.confirmFlagged && f.verified_by === null) {
      // Only the owner's own check makes a figure "human"; a delegated check makes it "extraction", with a note.
      if (delegated) return { ...f, verified_by: "extraction" as const, flags: [...f.flags, DELEGATED_NOTE] };
      return { ...f, verified_by: "human" as const };
    }
    return f;
  });
  const check = SpotCheckSchema.parse({
    sha256_of_source: source,
    passed: result.passed,
    checked_by: checkedBy,
    date: result.date,
    figures_checked: result.figuresChecked,
    figures_sha256: figuresFingerprint(updated.filter((f) => f.sha256_of_source === source)),
  });
  return { figures: updated, check };
}

/** D9: a source loads only if every figure is verified and a current, passed owner spot-check exists. */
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
    else if (check?.passed !== true) blocked.push({ sha256_of_source: sha, reason: "no passed owner spot-check" });
    else if (check.figures_sha256 !== figuresFingerprint(figs)) {
      blocked.push({ sha256_of_source: sha, reason: "figures changed since the owner's spot-check" });
    } else load.push(...figs);
  }
  return { load, blocked };
}
