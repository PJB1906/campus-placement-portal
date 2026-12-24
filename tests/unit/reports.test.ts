// The pure parts of the officer's reports (PR 6.1): package statistics, rates and CSV output.
import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv-out";
import { packageStats, placementRate, scaleTop } from "@/lib/report-math";
import { groupStats } from "@/lib/reports";

describe("packageStats", () => {
  it("gives count, lowest, median, average and highest, in whole rupees", () => {
    expect(packageStats([700000, 500000, 900000])).toEqual({
      offers: 3,
      min: 500000,
      median: 700000,
      mean: 700000,
      max: 900000,
    });
  });

  it("takes the middle two for an even count, and rounds halves of a rupee up", () => {
    expect(packageStats([600001, 600000])).toEqual({
      offers: 2,
      min: 600000,
      median: 600001,
      mean: 600001,
      max: 600001,
    });
  });

  it("keeps the median apart from the average when one package is far higher", () => {
    expect(packageStats([400000, 500000, 2000000])).toMatchObject({ median: 500000, mean: 966667 });
  });

  it("is null when there are no offers, instead of dividing by zero", () => {
    expect(packageStats([])).toBeNull();
  });
});

describe("scaleTop", () => {
  it.each([
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 4],
    [10, 10],
    [11, 20],
    [100, 100],
    [101, 200],
    [4567, 6000],
  ])("holds %i on a scale up to %i", (most, top) => {
    expect(scaleTop(most)).toBe(top);
  });
});

describe("placementRate", () => {
  it("is a percentage with one decimal", () => {
    expect(placementRate(1, 3)).toBe(33.3);
    expect(placementRate(2, 3)).toBe(66.7);
    expect(placementRate(3, 3)).toBe(100);
  });

  it("is null when nobody is registered", () => {
    expect(placementRate(0, 0)).toBeNull();
  });
});

describe("groupStats", () => {
  it("keeps two groups with the same label apart (two drives with one job title), sorted by label", () => {
    expect(
      groupStats([
        { key: "drive-b", label: "Engineer at Example Labs", amount: 700000 },
        { key: "drive-a", label: "Engineer at Example Labs", amount: 600000 },
        { key: "drive-a", label: "Engineer at Example Labs", amount: 800000 },
        { key: "drive-c", label: "Analyst at Example Labs", amount: 500000 },
      ]).map((r) => [r.key, r.group, r.offers, r.median]),
    ).toEqual([
      ["drive-c", "Analyst at Example Labs", 1, 500000],
      ["drive-a", "Engineer at Example Labs", 2, 700000],
      ["drive-b", "Engineer at Example Labs", 1, 700000],
    ]);
  });
});

describe("toCsv", () => {
  it("writes a header and rows, with CRLF line ends", () => {
    expect(
      toCsv(
        ["Group", "Offers"],
        [
          ["CSE", 2],
          ["IT", 0],
        ],
      ),
    ).toBe("Group,Offers\r\nCSE,2\r\nIT,0\r\n");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(toCsv(["A"], [['Say "hi", then\nleave']])).toBe('A\r\n"Say ""hi"", then\nleave"\r\n');
  });

  it("leaves empty cells for missing values", () => {
    expect(toCsv(["A", "B"], [[null, 1]])).toBe("A,B\r\n,1\r\n");
  });

  it("stops spreadsheets running text as a formula, by putting a ' in front", () => {
    const cell = (value: string) => toCsv(["A"], [[value]]).slice("A\r\n".length, -2);
    expect(cell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(cell("+1")).toBe("'+1");
    expect(cell("-1+2")).toBe("'-1+2");
    expect(cell("@cmd")).toBe("'@cmd");
    expect(cell("\tx")).toBe("'\tx");
    // A carriage return also needs quotes.
    expect(cell("\rx")).toBe('"\'\rx"');
    expect(cell(" =SUM(A1)")).toBe("' =SUM(A1)");
    expect(cell("Data Analyst")).toBe("Data Analyst");
  });

  it("keeps negative numbers as numbers", () => {
    expect(toCsv(["A"], [[-5]])).toBe("A\r\n-5\r\n");
  });
});
