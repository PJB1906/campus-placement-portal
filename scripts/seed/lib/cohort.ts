/**
 * Maps the OpenML 43307 placement cohort (215 anonymised MBA records, no names) to cohort_record
 * rows (DECISIONS D7, D14). Every row is validated with Zod against the values the dataset uses;
 * anything unexpected stops the load.
 */
import { z } from "zod";
import type { ArffValue } from "../../../src/lib/arff";

const percent = z.number().min(0).max(100);

const RowSchema = z
  .object({
    sl_no: z.number().int().positive(),
    gender: z.enum(["M", "F"]),
    ssc_p: percent,
    ssc_b: z.enum(["Central", "Others"]),
    hsc_p: percent,
    hsc_b: z.enum(["Central", "Others"]),
    hsc_s: z.enum(["Commerce", "Science", "Arts"]),
    degree_p: percent,
    degree_t: z.enum(["Comm&Mgmt", "Sci&Tech", "Others"]),
    workex: z.enum(["Yes", "No"]),
    etest_p: percent,
    specialisation: z.enum(["Mkt&HR", "Mkt&Fin"]),
    mba_p: percent,
    status: z.enum(["Placed", "Not Placed"]),
    salary: z.number().positive().nullable(),
  })
  .refine((r) => r.status === "Placed" || r.salary === null, { message: "an unplaced record has a salary" });

const COLUMNS = Object.keys(RowSchema.shape) as (keyof z.infer<typeof RowSchema>)[];

export type CohortRow = {
  sourceRowNo: number;
  gender: string;
  sscPercent: number;
  sscBoard: string;
  hscPercent: number;
  hscBoard: string;
  hscStream: string;
  degreePercent: number;
  degreeType: string;
  workExperience: boolean;
  etestPercent: number;
  specialisation: string;
  mbaPercent: number;
  placed: boolean;
  salary: number | null;
};

export const COHORT_COLLEGE = {
  name: "Campus Recruitment dataset (anonymised MBA cohort)",
  // The dataset does not say which institution it came from, so no city or college is named.
  city: "Not stated",
  kind: "DATASET_COHORT" as const,
  sourceUrl: "https://www.openml.org/d/43307",
};

export function cohortRowsFromArff(columns: string[], rows: ArffValue[][]): CohortRow[] {
  const missing = COLUMNS.filter((c) => !columns.includes(c));
  if (missing.length > 0) throw new Error(`cohort file lacks columns: ${missing.join(", ")}`);
  const seen = new Set<number>();
  return rows.map((row, i) => {
    const raw = Object.fromEntries(COLUMNS.map((c) => [c, row[columns.indexOf(c)] ?? null]));
    const parsed = RowSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new Error(`cohort row ${i + 1}: ${issue?.path.join(".") || "row"} ${issue?.message ?? "is invalid"}`);
    }
    const r = parsed.data;
    if (seen.has(r.sl_no)) throw new Error(`cohort row ${i + 1}: duplicate sl_no ${r.sl_no}`);
    seen.add(r.sl_no);
    return {
      sourceRowNo: r.sl_no,
      gender: r.gender,
      sscPercent: r.ssc_p,
      sscBoard: r.ssc_b,
      hscPercent: r.hsc_p,
      hscBoard: r.hsc_b,
      hscStream: r.hsc_s,
      degreePercent: r.degree_p,
      degreeType: r.degree_t,
      workExperience: r.workex === "Yes",
      etestPercent: r.etest_p,
      specialisation: r.specialisation,
      mbaPercent: r.mba_p,
      placed: r.status === "Placed",
      salary: r.salary,
    };
  });
}
