/**
 * Maps the OpenML 43307 placement cohort (215 anonymised MBA records, no names) to cohort_record
 * rows (DECISIONS D7, D14). Every value is checked; anything unexpected stops the load.
 */
import type { ArffValue } from "../../../src/lib/arff";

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

const REQUIRED = [
  "sl_no",
  "gender",
  "ssc_p",
  "ssc_b",
  "hsc_p",
  "hsc_b",
  "hsc_s",
  "degree_p",
  "degree_t",
  "workex",
  "etest_p",
  "specialisation",
  "mba_p",
  "status",
  "salary",
] as const;

export function cohortRowsFromArff(columns: string[], rows: ArffValue[][]): CohortRow[] {
  const index = Object.fromEntries(REQUIRED.map((c) => [c, columns.indexOf(c)])) as Record<
    (typeof REQUIRED)[number],
    number
  >;
  const missing = REQUIRED.filter((c) => index[c] === -1);
  if (missing.length > 0) throw new Error(`cohort file lacks columns: ${missing.join(", ")}`);

  const seen = new Set<number>();
  return rows.map((row, i) => {
    const where = `cohort row ${i + 1}`;
    const get = (c: (typeof REQUIRED)[number]) => row[index[c]] ?? null;
    const num = (c: (typeof REQUIRED)[number]) => {
      const v = get(c);
      if (typeof v !== "number") throw new Error(`${where}: ${c} must be a number`);
      return v;
    };
    const text = (c: (typeof REQUIRED)[number]) => {
      const v = get(c);
      if (typeof v !== "string" || v === "") throw new Error(`${where}: ${c} must be text`);
      return v;
    };
    const workex = text("workex");
    if (workex !== "Yes" && workex !== "No") throw new Error(`${where}: workex must be Yes or No`);
    const status = text("status");
    if (status !== "Placed" && status !== "Not Placed")
      throw new Error(`${where}: status must be Placed or Not Placed`);
    const placed = status === "Placed";
    const salary = get("salary");
    if (salary !== null && typeof salary !== "number") throw new Error(`${where}: salary must be a number or missing`);
    if (!placed && salary !== null) throw new Error(`${where}: an unplaced record has a salary`);
    const sourceRowNo = num("sl_no");
    if (seen.has(sourceRowNo)) throw new Error(`${where}: duplicate sl_no ${sourceRowNo}`);
    seen.add(sourceRowNo);
    return {
      sourceRowNo,
      gender: text("gender"),
      sscPercent: num("ssc_p"),
      sscBoard: text("ssc_b"),
      hscPercent: num("hsc_p"),
      hscBoard: text("hsc_b"),
      hscStream: text("hsc_s"),
      degreePercent: num("degree_p"),
      degreeType: text("degree_t"),
      workExperience: workex === "Yes",
      etestPercent: num("etest_p"),
      specialisation: text("specialisation"),
      mbaPercent: num("mba_p"),
      placed,
      salary,
    };
  });
}
