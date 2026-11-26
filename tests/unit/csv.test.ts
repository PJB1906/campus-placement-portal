// RFC 4180 CSV parsing used by the seed pipeline. Synthetic values only.
import { describe, expect, it } from "vitest";
import { parseCsv } from "../../scripts/seed/lib/csv";

describe("parseCsv", () => {
  it("splits rows and comma-separated fields", () => {
    expect(parseCsv("sl_no,status,salary\n1,Placed,250000\n2,Not Placed,\n")).toEqual([
      ["sl_no", "status", "salary"],
      ["1", "Placed", "250000"],
      ["2", "Not Placed", ""],
    ]);
  });

  it("does not add an empty row for a trailing newline, and works without one", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseCsv("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("treats CRLF exactly like LF", () => {
    expect(parseCsv("a,b\r\n1,2\r\n3,4\r\n")).toEqual(parseCsv("a,b\n1,2\n3,4\n"));
    expect(parseCsv("a,b\r\n1,2\r\n3,4")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("reads quoted fields containing commas, newlines and doubled quotes", () => {
    const text = 'id,company,note\n1,"Demo, Example Ltd","line one\nline two"\n2,"Sample ""Works""",plain\n';
    expect(parseCsv(text)).toEqual([
      ["id", "company", "note"],
      ["1", "Demo, Example Ltd", "line one\nline two"],
      ["2", 'Sample "Works"', "plain"],
    ]);
  });

  it("reads an empty quoted field and a field that is only a doubled quote", () => {
    expect(parseCsv('a,b,c\n"","""",x\n')).toEqual([
      ["a", "b", "c"],
      ["", '"', "x"],
    ]);
  });

  it("keeps empty fields at the start, middle and end of a row", () => {
    expect(parseCsv(",b,\na,,c\n")).toEqual([
      ["", "b", ""],
      ["a", "", "c"],
    ]);
  });

  it("skips completely empty lines, LF or CRLF, anywhere", () => {
    expect(parseCsv("\na,b\n\n1,2\n\n\n3,4\n\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
    expect(parseCsv("a,b\r\n\r\n1,2\r\n\r\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("keeps empty lines that are inside a quoted field", () => {
    expect(parseCsv('a,b\n1,"x\n\ny"\n')).toEqual([
      ["a", "b"],
      ["1", "x\n\ny"],
    ]);
  });

  it("does not trim fields", () => {
    expect(parseCsv(" a , b \n 1,2 \n")).toEqual([
      [" a ", " b "],
      [" 1", "2 "],
    ]);
  });

  it("returns no rows for empty input", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("\n\r\n")).toEqual([]);
  });

  it("throws on an unterminated quote", () => {
    expect(() => parseCsv('a,b\n1,"never closed\n2,3\n')).toThrow(Error);
    expect(() => parseCsv('a,"b')).toThrow(Error);
  });
});
