/**
 * Compares the Mendeley CSV with the OpenML 43307 ARFF row by row (matched on sl_no).
 * The Mendeley upload looks like a re-upload of the same Kaggle file (DECISIONS D8); this check
 * confirms it, or lists the differences so a person can decide what to do.
 */
import type { ArffValue } from "../../../src/lib/arff";

export type CrossCheck = { compared: number; differences: string[] };

const NUMERIC = new Set(["sl_no", "ssc_p", "hsc_p", "degree_p", "etest_p", "mba_p", "salary"]);

function same(column: string, a: ArffValue, b: string): boolean {
  if (a === null) return b.trim() === "";
  if (NUMERIC.has(column)) return b.trim() !== "" && Math.abs(Number(b) - Number(a)) < 1e-9;
  return String(a) === b;
}

/** `arffRows` follow `columns`; `csvRows` start with a header row naming the same columns. */
export function compareCohorts(columns: string[], arffRows: ArffValue[][], csvRows: string[][]): CrossCheck {
  const differences: string[] = [];
  const [header, ...data] = csvRows;
  if (!header) return { compared: 0, differences: ["CSV is empty"] };
  const csvIndex = columns.map((c) => header.indexOf(c));
  const missing = columns.filter((_, i) => csvIndex[i] === -1);
  if (missing.length > 0) return { compared: 0, differences: [`CSV lacks columns: ${missing.join(", ")}`] };

  const idCol = columns.indexOf("sl_no");
  const csvById = new Map(data.map((row) => [row[csvIndex[idCol] ?? -1], row]));
  if (arffRows.length !== data.length)
    differences.push(`row counts differ: ARFF ${arffRows.length}, CSV ${data.length}`);

  let compared = 0;
  for (const row of arffRows) {
    const id = String(row[idCol]);
    const csvRow = csvById.get(id);
    if (!csvRow) {
      differences.push(`sl_no ${id}: missing from CSV`);
      continue;
    }
    compared++;
    columns.forEach((column, i) => {
      const a = row[i] ?? null;
      const b = csvRow[csvIndex[i] ?? -1] ?? "";
      if (!same(column, a, b)) differences.push(`sl_no ${id}, ${column}: ARFF ${String(a)} vs CSV ${b}`);
    });
  }
  return { compared, differences };
}
