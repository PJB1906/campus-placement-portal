// check-raw's per-file validation. Fixtures are tiny synthetic files in a fresh temp dir.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkRawFile, type ExpectedFile } from "../../scripts/seed/lib/raw-checks";

let dir = "";

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-checks-"));
});

afterAll(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function write(name: string, content: string): string {
  const p = path.join(dir, name);
  fs.writeFileSync(p, content, "utf8");
  return p;
}

const COLUMNS = ["sl_no", "status", "salary"];

function expected(overrides: Partial<ExpectedFile> & Pick<ExpectedFile, "path" | "format">): ExpectedFile {
  return { id: "demo-source", columns: COLUMNS, rows: 3, licence: "CC0: Public Domain", ...overrides };
}

// Lines: 1 relation, 2-4 attributes, 5 @data, 6-8 rows.
const ARFF_3 = [
  "@relation demo",
  "@attribute sl_no numeric",
  "@attribute status {Placed,'Not Placed'}",
  "@attribute salary numeric",
  "@data",
  "1,Placed,250000",
  "2,'Not Placed',?",
  "3,Placed,300000",
  "",
].join("\n");

const CSV_3 = 'sl_no,status,salary\n1,Placed,250000\n2,Not Placed,\n3,Placed,"300,000"\n';

const joined = (problems: string[]) => problems.join("\n");

describe("checkRawFile: missing file", () => {
  it("reports a missing file with rows null", async () => {
    for (const format of ["arff", "csv"] as const) {
      const result = await checkRawFile(expected({ path: path.join(dir, `does-not-exist.${format}`), format }));
      expect(result.id).toBe("demo-source");
      expect(result.ok).toBe(false);
      expect(result.rows).toBeNull();
      expect(joined(result.problems)).toMatch(/missing/i);
    }
  });
});

describe("checkRawFile: arff", () => {
  it("passes a correct file", async () => {
    const p = write("ok.arff", ARFF_3);
    expect(await checkRawFile(expected({ path: p, format: "arff" }))).toEqual({
      id: "demo-source",
      ok: true,
      problems: [],
      rows: 3,
    });
  });

  it("passes a correct CRLF file", async () => {
    const p = write("ok-crlf.arff", ARFF_3.replace(/\n/g, "\r\n"));
    const result = await checkRawFile(expected({ path: p, format: "arff" }));
    expect(result).toMatchObject({ ok: true, problems: [], rows: 3 });
  });

  it("fails when the columns are in a different order", async () => {
    const p = write("ok-order.arff", ARFF_3);
    const result = await checkRawFile(expected({ path: p, format: "arff", columns: ["status", "sl_no", "salary"] }));
    expect(result.ok).toBe(false);
    expect(joined(result.problems)).toMatch(/columns/i);
  });

  it("fails when a column name differs only in case, or a column is missing", async () => {
    const p = write("ok-case.arff", ARFF_3);
    const upper = await checkRawFile(expected({ path: p, format: "arff", columns: ["SL_NO", "status", "salary"] }));
    expect(upper.ok).toBe(false);
    expect(joined(upper.problems)).toMatch(/columns/i);
    const extra = await checkRawFile(
      expected({ path: p, format: "arff", columns: ["sl_no", "status", "salary", "workex"] }),
    );
    expect(extra.ok).toBe(false);
    expect(joined(extra.problems)).toMatch(/columns/i);
  });

  it("fails on a wrong row count and names both numbers", async () => {
    const p = write("count.arff", ARFF_3);
    const result = await checkRawFile(expected({ path: p, format: "arff", rows: 215 }));
    expect(result.ok).toBe(false);
    expect(result.rows).toBe(3);
    const text = joined(result.problems);
    expect(text).toContain("215");
    expect(text).toMatch(/\b3\b/);
  });

  it("fails on a parse error and names the line", async () => {
    // Line 7 has a non-numeric sl_no.
    const p = write("bad.arff", ARFF_3.replace("2,'Not Placed',?", "two,'Not Placed',?"));
    const result = await checkRawFile(expected({ path: p, format: "arff" }));
    expect(result.ok).toBe(false);
    const text = joined(result.problems);
    expect(text).toMatch(/line/i);
    expect(text).toMatch(/\b7\b/);
  });

  it("counts rows correctly in a file larger than one stream chunk", async () => {
    const lines = ["@relation big", "@attribute id numeric", "@attribute note string", "@data"];
    for (let i = 1; i <= 3000; i++) {
      lines.push(`${i},'note ${i}, with a comma, an escaped \\' quote\nand a second line - café'`);
    }
    const p = write("big.arff", lines.join("\n") + "\n");
    expect(fs.statSync(p).size).toBeGreaterThan(150_000);
    const result = await checkRawFile(expected({ path: p, format: "arff", columns: ["id", "note"], rows: 3000 }));
    expect(result).toMatchObject({ ok: true, problems: [], rows: 3000 });
  });
});

describe("checkRawFile: csv", () => {
  it("passes a correct file and does not count the header", async () => {
    const p = write("ok.csv", CSV_3);
    expect(await checkRawFile(expected({ path: p, format: "csv" }))).toEqual({
      id: "demo-source",
      ok: true,
      problems: [],
      rows: 3,
    });
  });

  it("counts records, not physical lines, and skips empty lines", async () => {
    const p = write("multiline.csv", 'sl_no,status,salary\r\n1,"Placed\r\nafter interview",1\r\n\r\n2,"x",2\r\n3,y,3');
    const result = await checkRawFile(expected({ path: p, format: "csv" }));
    expect(result).toMatchObject({ ok: true, problems: [], rows: 3 });
  });

  it("fails when the header does not match the columns", async () => {
    const p = write("ok-cols.csv", CSV_3);
    const reordered = await checkRawFile(expected({ path: p, format: "csv", columns: ["sl_no", "salary", "status"] }));
    expect(reordered.ok).toBe(false);
    expect(joined(reordered.problems)).toMatch(/columns/i);
    const fewer = await checkRawFile(expected({ path: p, format: "csv", columns: ["sl_no", "status"] }));
    expect(fewer.ok).toBe(false);
    expect(joined(fewer.problems)).toMatch(/columns/i);
  });

  it("fails on a wrong row count and names both numbers", async () => {
    const p = write("count.csv", CSV_3);
    const result = await checkRawFile(expected({ path: p, format: "csv", rows: 215 }));
    expect(result.ok).toBe(false);
    expect(result.rows).toBe(3);
    const text = joined(result.problems);
    expect(text).toContain("215");
    expect(text).toMatch(/\b3\b/);
  });

  it("fails on an unterminated quote and mentions the line", async () => {
    const p = write("bad.csv", 'sl_no,status,salary\n1,Placed,1\n2,"never closed,2\n3,Placed,3\n');
    const result = await checkRawFile(expected({ path: p, format: "csv" }));
    expect(result.ok).toBe(false);
    expect(joined(result.problems)).toMatch(/line/i);
  });

  it("fails on an empty file", async () => {
    const p = write("empty.csv", "");
    const result = await checkRawFile(expected({ path: p, format: "csv" }));
    expect(result.ok).toBe(false);
    expect(result.problems.length).toBeGreaterThan(0);
  });

  it("counts rows correctly in a file larger than one stream chunk", async () => {
    const lines = ["id,note"];
    for (let i = 1; i <= 3000; i++) lines.push(`${i},"note ${i}, with a comma, a ""quote""\nand a second line - café"`);
    const p = write("big.csv", lines.join("\r\n") + "\r\n");
    expect(fs.statSync(p).size).toBeGreaterThan(150_000);
    const result = await checkRawFile(expected({ path: p, format: "csv", columns: ["id", "note"], rows: 3000 }));
    expect(result).toMatchObject({ ok: true, problems: [], rows: 3000 });
  });
});
