// Mapping the OpenML 43307 ARFF rows to cohort records. The rows below are made up.
import { describe, expect, it } from "vitest";
import { cohortRowsFromArff } from "../../scripts/seed/lib/cohort";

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
const placed = [
  1,
  "M",
  67,
  "Others",
  91,
  "Others",
  "Commerce",
  58,
  "Sci&Tech",
  "No",
  55,
  "Mkt&HR",
  58.8,
  "Placed",
  270000,
];
const notPlaced = [
  2,
  "F",
  56,
  "Central",
  52,
  "Central",
  "Science",
  52,
  "Sci&Tech",
  "Yes",
  66,
  "Mkt&HR",
  59.43,
  "Not Placed",
  null,
];

describe("cohortRowsFromArff", () => {
  it("maps each column, turning workex and status into true/false", () => {
    expect(cohortRowsFromArff(COLUMNS, [placed, notPlaced])).toEqual([
      {
        sourceRowNo: 1,
        gender: "M",
        sscPercent: 67,
        sscBoard: "Others",
        hscPercent: 91,
        hscBoard: "Others",
        hscStream: "Commerce",
        degreePercent: 58,
        degreeType: "Sci&Tech",
        workExperience: false,
        etestPercent: 55,
        specialisation: "Mkt&HR",
        mbaPercent: 58.8,
        placed: true,
        salary: 270000,
      },
      {
        sourceRowNo: 2,
        gender: "F",
        sscPercent: 56,
        sscBoard: "Central",
        hscPercent: 52,
        hscBoard: "Central",
        hscStream: "Science",
        degreePercent: 52,
        degreeType: "Sci&Tech",
        workExperience: true,
        etestPercent: 66,
        specialisation: "Mkt&HR",
        mbaPercent: 59.43,
        placed: false,
        salary: null,
      },
    ]);
  });

  it("accepts the columns in any order", () => {
    const order = [...COLUMNS].reverse();
    const rows = [placed].map((r) => [...r].reverse());
    expect(cohortRowsFromArff(order, rows)[0]?.sourceRowNo).toBe(1);
  });

  it.each([
    ["a missing column", COLUMNS.slice(1), [placed.slice(1)]],
    ["an unknown workex value", COLUMNS, [[...placed.slice(0, 9), "Maybe", ...placed.slice(10)]]],
    ["an unknown status", COLUMNS, [[...placed.slice(0, 13), "Hired", 270000]]],
    ["a salary on an unplaced row", COLUMNS, [[...notPlaced.slice(0, 14), 100000]]],
    ["a missing percentage", COLUMNS, [[1, "M", null, ...placed.slice(3)]]],
    ["a duplicate row number", COLUMNS, [placed, placed]],
  ])("rejects %s", (_label, columns, rows) => {
    expect(() => cohortRowsFromArff(columns as string[], rows as (string | number | null)[][])).toThrow();
  });
});
