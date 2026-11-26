// Mapping OpenML 43307 rows to cohort records. The two rows below are invented (not from the
// dataset); they only use the dataset's column names and allowed values.
import { describe, expect, it } from "vitest";
import { cohortRowsFromArff } from "../../scripts/seed/lib/cohort";

type Cell = string | number | null;

const COLUMNS = [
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
];
const placed: Cell[] = [
  1,
  "M",
  61.5,
  "Others",
  72.25,
  "Others",
  "Commerce",
  64.75,
  "Sci&Tech",
  "No",
  70.5,
  "Mkt&HR",
  60.25,
  "Placed",
  312000,
];
const notPlaced: Cell[] = [
  2,
  "F",
  55.5,
  "Central",
  58.75,
  "Central",
  "Arts",
  57.25,
  "Comm&Mgmt",
  "Yes",
  62.5,
  "Mkt&Fin",
  57.75,
  "Not Placed",
  null,
];
const withCell = (row: Cell[], column: string, value: Cell): Cell[] =>
  row.map((v, i) => (COLUMNS[i] === column ? value : v));

describe("cohortRowsFromArff", () => {
  it("maps each column, turning workex and status into true/false", () => {
    expect(cohortRowsFromArff(COLUMNS, [placed, notPlaced])).toEqual([
      {
        sourceRowNo: 1,
        gender: "M",
        sscPercent: 61.5,
        sscBoard: "Others",
        hscPercent: 72.25,
        hscBoard: "Others",
        hscStream: "Commerce",
        degreePercent: 64.75,
        degreeType: "Sci&Tech",
        workExperience: false,
        etestPercent: 70.5,
        specialisation: "Mkt&HR",
        mbaPercent: 60.25,
        placed: true,
        salary: 312000,
      },
      {
        sourceRowNo: 2,
        gender: "F",
        sscPercent: 55.5,
        sscBoard: "Central",
        hscPercent: 58.75,
        hscBoard: "Central",
        hscStream: "Arts",
        degreePercent: 57.25,
        degreeType: "Comm&Mgmt",
        workExperience: true,
        etestPercent: 62.5,
        specialisation: "Mkt&Fin",
        mbaPercent: 57.75,
        placed: false,
        salary: null,
      },
    ]);
  });

  it("accepts the columns in any order", () => {
    const order = [...COLUMNS].reverse();
    expect(cohortRowsFromArff(order, [[...placed].reverse()])[0]?.sourceRowNo).toBe(1);
  });

  it.each([
    ["an unknown workex value", withCell(placed, "workex", "Maybe")],
    ["an unknown status", withCell(placed, "status", "Hired")],
    ["an unknown gender", withCell(placed, "gender", "X")],
    ["an unknown specialisation", withCell(placed, "specialisation", "Ops")],
    ["a salary on an unplaced row", withCell(notPlaced, "salary", 100000)],
    ["a missing percentage", withCell(placed, "ssc_p", null)],
    ["a percentage above 100", withCell(placed, "mba_p", 101)],
    ["a salary of 0", withCell(placed, "salary", 0)],
  ])("rejects %s", (_label, row) => {
    expect(() => cohortRowsFromArff(COLUMNS, [row])).toThrow(/cohort row 1/);
  });

  it("rejects a missing column and a duplicate row number", () => {
    expect(() => cohortRowsFromArff(COLUMNS.slice(1), [placed.slice(1)])).toThrow(/lacks columns: sl_no/);
    expect(() => cohortRowsFromArff(COLUMNS, [placed, placed])).toThrow(/duplicate sl_no 1/);
  });
});
