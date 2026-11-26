// ARFF parser used by the seed pipeline (OpenML mirrors are ARFF files).
// All fixtures below are synthetic: made-up tables, values and company names, no people.
import { describe, expect, it } from "vitest";
import { ArffParseError, ArffStreamParser, parseArff, type ArffHeader, type ArffValue } from "@/lib/arff";

// A 15-column placement-like table. Keywords and types in mixed case, comments and blank lines
// in the header and between rows, a quoted relation name, and a missing salary on row 3.
const PLACEMENT = String.raw`% Synthetic placement-like table (made-up values)
@RELATION 'Campus-Recruitment-demo'

   % indented comment in the header
@attribute sl_no numeric
@Attribute gender {M, F}
@attribute ssc_p REAL
@attribute ssc_b {Central,Others}
@attribute hsc_p real
@attribute hsc_b { Central , Others }
@attribute hsc_s {Commerce, Science, Arts}
@attribute degree_p Numeric
@attribute degree_t {Sci&Tech, Comm&Mgmt, Others}
@attribute workex {Yes,No}
@attribute etest_p INTEGER
@attribute specialisation {Mkt&HR, Mkt&Fin}
@attribute mba_p numeric
@attribute status {Placed, 'Not Placed'}
@attribute salary numeric

@DATA
1,M,67.0,Others,91.0,Others,Commerce,58.0,Sci&Tech,No,55,Mkt&HR,58.8,Placed,270000
  % comment between rows

2, F , 79.33,Central,78.33,Others,Science,77.48,Sci&Tech,Yes,86,Mkt&Fin,66.28,Placed,200000.0
3,M,65,Central,68,Central,Arts,64,Comm&Mgmt,No,75,Mkt&Fin,57.8,'Not Placed',?
`;

const PLACEMENT_COLUMNS = [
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

const PLACEMENT_ROWS: ArffValue[][] = [
  [1, "M", 67, "Others", 91, "Others", "Commerce", 58, "Sci&Tech", "No", 55, "Mkt&HR", 58.8, "Placed", 270000],
  [
    2,
    "F",
    79.33,
    "Central",
    78.33,
    "Others",
    "Science",
    77.48,
    "Sci&Tech",
    "Yes",
    86,
    "Mkt&Fin",
    66.28,
    "Placed",
    200000,
  ],
  [3, "M", 65, "Central", 68, "Central", "Arts", 64, "Comm&Mgmt", "No", 75, "Mkt&Fin", 57.8, "Not Placed", null],
];

// A postings-like table. Row 101 has a quoted description over three physical lines (11-13)
// with commas, escaped quotes and a '%'. Rows 102-104 are on lines 14, 15 and 16.
const POSTINGS = String.raw`% Synthetic postings-like table (made-up companies)
@relation "postings demo"
@attribute job_id NUMERIC
@attribute 'company name' STRING
@attribute "job title" string
@attribute description string
@attribute listed_on DATE "yyyy-MM-dd"
@attribute work_type {FULL_TIME, INTERNSHIP, 'PART TIME'}
@attribute max_salary numeric
@data
101,'Demo Analytics Example Ltd',"Junior Data Analyst",'Build dashboards, clean data, and write reports.
Work with the \"ops\" team, the sales team, and others.
It\'s a fresher role, 100% on site.',2026-01-15,FULL_TIME,?
102, "Example Systems" , 'Graduate Engineer \'Trainee\'' ,"Line one\nLine two\tTabbed, with a backslash \\ here and a CR\r.",'2026-02-01','PART TIME',85000.50
103,'Sample Works',Intern,'?',2026-03-10,INTERNSHIP,-3
104,"Demo, Comma Co",Analyst,"",2026-04-01,INTERNSHIP,1e3
`;

const POSTINGS_ROWS: ArffValue[][] = [
  [
    101,
    "Demo Analytics Example Ltd",
    "Junior Data Analyst",
    'Build dashboards, clean data, and write reports.\nWork with the "ops" team, the sales team, and others.\nIt\'s a fresher role, 100% on site.',
    "2026-01-15",
    "FULL_TIME",
    null,
  ],
  [
    102,
    "Example Systems",
    "Graduate Engineer 'Trainee'",
    "Line one\nLine two\tTabbed, with a backslash \\ here and a CR\r.",
    "2026-02-01",
    "PART TIME",
    85000.5,
  ],
  [103, "Sample Works", "Intern", "?", "2026-03-10", "INTERNSHIP", -3],
  [104, "Demo, Comma Co", "Analyst", "", "2026-04-01", "INTERNSHIP", 1000],
];

const toCrlf = (text: string) => text.replace(/\n/g, "\r\n");

function streamParse(text: string, chunks: string[]) {
  const rows: ArffValue[][] = [];
  const parser = new ArffStreamParser((row) => rows.push(row));
  for (const c of chunks) parser.push(c);
  parser.end();
  return { header: parser.header, rows, rowCount: parser.rowCount, text };
}

function chunksOf(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error("expected the call to throw");
}

function expectParseError(fn: () => unknown, line?: number): ArffParseError {
  const err = catchError(fn);
  expect(err).toBeInstanceOf(ArffParseError);
  expect(err).toBeInstanceOf(Error);
  const e = err as ArffParseError;
  if (line !== undefined) expect(e.line).toBe(line);
  return e;
}

function typesOf(header: ArffHeader) {
  return header.attributes.map((a) => [a.name, a.type]);
}

// Builds a minimal file with one numeric id and one string note, plus the given data lines.
const tiny = (dataLines: string) =>
  `@relation tiny\n@attribute id numeric\n@attribute note string\n@data\n${dataLines}`;

describe("parseArff: header", () => {
  it("reads the relation and 15 attributes of the placement-like table, with mixed-case keywords", () => {
    const { header } = parseArff(PLACEMENT);
    expect(header.relation).toBe("Campus-Recruitment-demo");
    expect(header.attributes.map((a) => a.name)).toEqual(PLACEMENT_COLUMNS);
    expect(header.attributes.map((a) => a.type)).toEqual([
      "numeric",
      "nominal",
      "numeric",
      "nominal",
      "numeric",
      "nominal",
      "nominal",
      "numeric",
      "nominal",
      "nominal",
      "numeric",
      "nominal",
      "numeric",
      "nominal",
      "numeric",
    ]);
  });

  it("trims and unquotes nominal values", () => {
    const { header } = parseArff(PLACEMENT);
    const byName = new Map(header.attributes.map((a) => [a.name, a]));
    expect(byName.get("gender")?.values).toEqual(["M", "F"]);
    expect(byName.get("hsc_b")?.values).toEqual(["Central", "Others"]);
    expect(byName.get("status")?.values).toEqual(["Placed", "Not Placed"]);

    const { header: h2 } = parseArff(`@relation r\n@attribute k { a , b,'c d' , "e f"}\n@data\n`);
    expect(h2.attributes[0]?.values).toEqual(["a", "b", "c d", "e f"]);
  });

  it("accepts bare, single-quoted and double-quoted relation names", () => {
    expect(parseArff("@relation placement_demo\n@attribute a numeric\n@data\n").header.relation).toBe("placement_demo");
    expect(parseArff("@relation 'campus demo'\n@attribute a numeric\n@data\n").header.relation).toBe("campus demo");
    expect(parseArff('@relation "campus demo 2"\n@attribute a numeric\n@data\n').header.relation).toBe("campus demo 2");
  });

  it("accepts quoted attribute names with spaces, string types and dates with a format", () => {
    const { header } = parseArff(POSTINGS);
    expect(header.relation).toBe("postings demo");
    expect(typesOf(header)).toEqual([
      ["job_id", "numeric"],
      ["company name", "string"],
      ["job title", "string"],
      ["description", "string"],
      ["listed_on", "date"],
      ["work_type", "nominal"],
      ["max_salary", "numeric"],
    ]);
    expect(header.attributes[5]?.values).toEqual(["FULL_TIME", "INTERNSHIP", "PART TIME"]);
  });

  it("maps numeric, real and integer (any case) to numeric, and accepts date without a format", () => {
    const text = [
      "@RELATION r",
      "@ATTRIBUTE a NUMERIC",
      "@attribute b Real",
      "@attribute c integer",
      "@attribute d STRING",
      "@attribute e date",
      "@attribute f Date 'yyyy-MM-dd HH:mm:ss'",
      "@Data",
      "",
    ].join("\n");
    expect(typesOf(parseArff(text).header)).toEqual([
      ["a", "numeric"],
      ["b", "numeric"],
      ["c", "numeric"],
      ["d", "string"],
      ["e", "date"],
      ["f", "date"],
    ]);
  });

  it("rejects relational and unknown attribute types with the attribute's line", () => {
    expectParseError(() => parseArff("@relation r\n@attribute id numeric\n@attribute bag relational\n@data\n"), 3);
    expectParseError(() => parseArff("@relation r\n\n@attribute x blob\n@data\n"), 3);
  });
});

describe("parseArff: data rows", () => {
  it("parses the placement-like rows: numbers, trimmed values, quoted nominal, ? as null", () => {
    expect(parseArff(PLACEMENT).rows).toEqual(PLACEMENT_ROWS);
  });

  it("parses quoted multi-line values with commas and every escape", () => {
    expect(parseArff(POSTINGS).rows).toEqual(POSTINGS_ROWS);
  });

  it("keeps whitespace inside quotes and reads empty quoted values as empty strings", () => {
    const { rows } = parseArff(tiny("1, '  padded  '\n2,''\n"));
    expect(rows).toEqual([
      [1, "  padded  "],
      [2, ""],
    ]);
  });

  it("treats unquoted ? as null for every type, and quoted '?' or \"?\" as the string ?", () => {
    const text = [
      "@relation r",
      "@attribute n numeric",
      "@attribute s string",
      "@attribute k {x, y}",
      "@attribute d date",
      "@data",
      "?,?,?,?",
      "1,'?',x,\"?\"",
      "",
    ].join("\n");
    expect(parseArff(text).rows).toEqual([
      [null, null, null, null],
      [1, "?", "x", "?"],
    ]);
  });

  it("converts numeric values with Number semantics: decimals, negatives, exponents", () => {
    const { rows } = parseArff(tiny("2.5,a\n-3,b\n1e3,c\n0,d\n"));
    expect(rows.map((r) => r[0])).toEqual([2.5, -3, 1000, 0]);
  });

  it("keeps the % and blank lines that are inside a quoted value", () => {
    const { rows } = parseArff(tiny("1,'first\n\n% not a comment\n  last'\n2,'x'\n"));
    expect(rows).toEqual([
      [1, "first\n\n% not a comment\n  last"],
      [2, "x"],
    ]);
  });

  it("delivers a last row that has no trailing newline", () => {
    expect(parseArff(tiny("1,a\n2,b")).rows).toEqual([
      [1, "a"],
      [2, "b"],
    ]);
  });

  it("returns no rows for a file that ends right after @data", () => {
    const { header, rows } = parseArff("@relation r\n@attribute a numeric\n@data\n");
    expect(header.attributes).toHaveLength(1);
    expect(rows).toEqual([]);
  });
});

describe("parseArff: CRLF", () => {
  it("parses CRLF files exactly like LF files", () => {
    expect(parseArff(toCrlf(PLACEMENT))).toEqual(parseArff(PLACEMENT));
    expect(parseArff(toCrlf(POSTINGS))).toEqual(parseArff(POSTINGS));
    expect(parseArff(toCrlf(POSTINGS)).rows).toEqual(POSTINGS_ROWS);
  });
});

describe("parseArff: errors", () => {
  it("rejects a non-numeric value in a numeric column, with the physical line of that row", () => {
    // Row 103 is on physical line 15 because row 101 spans lines 11-13.
    const bad = POSTINGS.replace("INTERNSHIP,-3", "INTERNSHIP,abc");
    expectParseError(() => parseArff(bad), 15);
    expectParseError(() => parseArff(toCrlf(bad)), 15);
  });

  it("rejects numbers with trailing junk rather than reading a prefix", () => {
    expectParseError(() => parseArff(tiny("1,a\n12abc,b\n")), 6);
  });

  it("rejects a nominal value that is not declared", () => {
    const bad = PLACEMENT.replace("No,75,Mkt&Fin", "Maybe,75,Mkt&Fin");
    // Row 3 is on line 26 of the placement fixture.
    expectParseError(() => parseArff(bad), 26);
  });

  it("rejects rows with too few or too many values, with the line", () => {
    expectParseError(() => parseArff(tiny("1,a\n2\n")), 6);
    expectParseError(() => parseArff(tiny("1,a\n2,b,c\n")), 6);
  });

  it("rejects sparse rows with a message that says sparse", () => {
    const e = expectParseError(() => parseArff(tiny("{0 1, 1 'x'}\n")), 5);
    expect(e.message).toMatch(/sparse/i);
  });

  it("rejects an unterminated quote at end()", () => {
    const parser = new ArffStreamParser(() => {});
    expect(() => parser.push(tiny("1,'never closed\n2,b\n"))).not.toThrow();
    expectParseError(() => parser.end());
    expectParseError(() => parseArff(tiny("1,'never closed")));
  });

  it("rejects a file with no @data section", () => {
    expectParseError(() => parseArff("@relation r\n@attribute a numeric\n"));
    const parser = new ArffStreamParser(() => {});
    expectParseError(() => {
      parser.push("@relation r\n@attribute a numeric\n");
      parser.end();
    });
  });

  it("rejects data rows that come before @data", () => {
    expectParseError(() => parseArff("@relation r\n@attribute a numeric\n1\n@data\n2\n"));
  });
});

describe("ArffStreamParser", () => {
  it("has a null header before @data and the full header once @data is reached", () => {
    const rows: ArffValue[][] = [];
    const parser = new ArffStreamParser((r) => rows.push(r));
    parser.push("@relation r\n@attribute id numeric\n@attribute note string\n");
    expect(parser.header).toBeNull();
    parser.push("@data\n");
    expect(parser.header?.relation).toBe("r");
    expect(parser.header?.attributes.map((a) => a.name)).toEqual(["id", "note"]);
    expect(parser.rowCount).toBe(0);
    parser.push("1,a\n2,b\n3,c");
    parser.end();
    expect(rows).toEqual([
      [1, "a"],
      [2, "b"],
      [3, "c"],
    ]);
    expect(parser.rowCount).toBe(3);
  });

  it("keeps rowCount equal to the rows delivered to onRow after every push", () => {
    let delivered = 0;
    const parser = new ArffStreamParser(() => {
      delivered += 1;
    });
    for (const c of chunksOf(POSTINGS, 9)) {
      parser.push(c);
      expect(parser.rowCount).toBe(delivered);
    }
    parser.end();
    expect(delivered).toBe(4);
    expect(parser.rowCount).toBe(4);
  });

  it("gives the same header and rows as parseArff", () => {
    const whole = parseArff(POSTINGS);
    const streamed = streamParse(POSTINGS, [POSTINGS]);
    expect(streamed.header).toEqual(whole.header);
    expect(streamed.rows).toEqual(whole.rows);
  });
});

describe("ArffStreamParser: chunk independence", () => {
  const cases = [
    ["placement LF", PLACEMENT, PLACEMENT_ROWS],
    ["placement CRLF", toCrlf(PLACEMENT), PLACEMENT_ROWS],
    ["postings LF", POSTINGS, POSTINGS_ROWS],
    ["postings CRLF", toCrlf(POSTINGS), POSTINGS_ROWS],
  ] as const;

  it("fixtures contain the awkward spots the chunk tests must cross", () => {
    const crlf = toCrlf(POSTINGS);
    expect(crlf).toContain("\\'"); // escape
    expect(crlf).toContain("\r\n"); // CRLF
    expect(crlf).toContain("reports.\r\nWork"); // newline inside a quote
    expect(crlf).toContain("@data"); // keyword
  });

  for (const [name, text, expectedRows] of cases) {
    it(`${name}: chunks of every size 1-7 and one whole chunk give identical results`, () => {
      const reference = streamParse(text, [text]);
      expect(reference.rows).toEqual(expectedRows);
      for (let size = 1; size <= 7; size++) {
        const r = streamParse(text, chunksOf(text, size));
        expect(r.header, `chunk size ${size}`).toEqual(reference.header);
        expect(r.rows, `chunk size ${size}`).toEqual(expectedRows);
        expect(r.rowCount, `chunk size ${size}`).toBe(expectedRows.length);
      }
    });

    it(`${name}: a split at every single position gives identical results`, () => {
      const reference = streamParse(text, [text]);
      for (let i = 1; i < text.length; i++) {
        const r = streamParse(text, [text.slice(0, i), text.slice(i)]);
        expect(r.header, `split at ${i}`).toEqual(reference.header);
        expect(r.rows, `split at ${i}`).toEqual(expectedRows);
      }
    });
  }

  it("accepts empty chunks", () => {
    const r = streamParse(POSTINGS, ["", POSTINGS.slice(0, 50), "", POSTINGS.slice(50), ""]);
    expect(r.rows).toEqual(POSTINGS_ROWS);
  });

  it("reports the same error line whatever the chunk size", () => {
    const bad = toCrlf(POSTINGS.replace("INTERNSHIP,-3", "INTERNSHIP,abc"));
    for (let size = 1; size <= 7; size++) {
      expectParseError(() => streamParse(bad, chunksOf(bad, size)), 15);
    }
  });
});
