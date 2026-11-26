import { describe, expect, it } from "vitest";
import { compareCohorts } from "../../scripts/seed/lib/cross-check";

// Made-up rows in the placement dataset's shape.
const COLUMNS = ["sl_no", "gender", "mba_p", "status", "salary"];
const ARFF = [
  [1, "M", 58.8, "Placed", 270000],
  [2, "F", 66.28, "Not Placed", null],
];
const CSV_HEADER = ["sl_no", "gender", "mba_p", "status", "salary"];

describe("compareCohorts", () => {
  it("reports no differences when every value matches, including a blank salary for null", () => {
    const csv = [CSV_HEADER, ["1", "M", "58.8", "Placed", "270000.0"], ["2", "F", "66.28", "Not Placed", ""]];
    expect(compareCohorts(COLUMNS, ARFF, csv)).toEqual({ compared: 2, differences: [] });
  });

  it("matches rows by sl_no, not by position, and accepts a different column order", () => {
    const header = ["salary", "status", "mba_p", "gender", "sl_no"];
    const csv = [header, ["", "Not Placed", "66.28", "F", "2"], ["270000", "Placed", "58.8", "M", "1"]];
    expect(compareCohorts(COLUMNS, ARFF, csv).differences).toEqual([]);
  });

  it("lists each differing value", () => {
    const csv = [CSV_HEADER, ["1", "M", "58.9", "Placed", "270000"], ["2", "F", "66.28", "Placed", ""]];
    expect(compareCohorts(COLUMNS, ARFF, csv).differences).toEqual([
      "sl_no 1, mba_p: ARFF 58.8 vs CSV 58.9",
      "sl_no 2, status: ARFF Not Placed vs CSV Placed",
    ]);
  });

  it("reports missing rows, extra rows and missing columns", () => {
    expect(compareCohorts(COLUMNS, ARFF, [CSV_HEADER, ["1", "M", "58.8", "Placed", "270000"]]).differences).toEqual([
      "row counts differ: ARFF 2, CSV 1",
      "sl_no 2: missing from CSV",
    ]);
    expect(compareCohorts(COLUMNS, ARFF, [["sl_no", "gender"]]).differences).toEqual([
      "CSV lacks columns: mba_p, status, salary",
    ]);
  });
});
