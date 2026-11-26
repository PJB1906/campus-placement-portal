// Cases found in review of the ARFF parser: error paths, nominal lists, numbers, CR handling, limits.
import { describe, expect, it } from "vitest";
import { ArffParseError, ArffStreamParser, parseArff } from "@/lib/arff";

const HEAD = "@relation r\n@attribute n numeric\n@attribute s string\n@data\n";

function parseError(text: string): ArffParseError {
  try {
    parseArff(text);
  } catch (err) {
    if (err instanceof ArffParseError) return err;
    throw err;
  }
  throw new Error("expected an ArffParseError");
}

describe("arff: error paths", () => {
  it("rejects an empty unquoted numeric value instead of reading it as 0", () => {
    expect(parseError(`${HEAD}1,a\n,b\n`).line).toBe(6);
  });

  it("rejects text after a closing quote", () => {
    expect(parseError(`${HEAD}1,'a'b\n`).line).toBe(5);
  });

  it.each([
    ["@data before any attribute", "@relation r\n@data\n1\n", 2],
    ["an attribute without a name", "@relation r\n@attribute\n@data\n", 2],
    ["a nominal list without a closing brace", "@relation r\n@attribute k {a, b\n@data\n", 2],
    ["an unterminated quote in the header", "@relation r\n@attribute 'k numeric\n@data\n", 2],
  ])("rejects %s", (_label, text, line) => {
    expect(parseError(text).line).toBe(line);
  });

  it.each(["0x1F", "0b11", "0o7", "Infinity", "1_000"])("rejects %s as a number", (value) => {
    expect(parseError(`${HEAD}${value},a\n`).line).toBe(5);
  });

  it.each([
    ["1", 1],
    ["-2.5", -2.5],
    ["+3", 3],
    [".5", 0.5],
    ["5.", 5],
    ["1e3", 1000],
    ["2.5E-2", 0.025],
  ])("accepts the decimal number %s", (value, expected) => {
    expect(parseArff(`${HEAD}${value},a\n`).rows[0]?.[0]).toBe(expected);
  });

  it("does not echo field values in error messages", () => {
    const err = parseError(`${HEAD}secret-value-123,a\n`);
    expect(err.message).not.toContain("secret-value-123");
    expect(err.message).toContain("n");
  });
});

describe("arff: nominal lists", () => {
  it("keeps quoted values exactly, including spaces", () => {
    const { header, rows } = parseArff("@relation r\n@attribute k {' a ', b}\n@data\n' a '\nb\n");
    expect(header.attributes[0]?.values).toEqual([" a ", "b"]);
    expect(rows).toEqual([[" a "], ["b"]]);
  });

  it("reads an unquoted value up to the next comma", () => {
    const { header } = parseArff("@relation r\n@attribute k {Not Placed, Placed}\n@data\n");
    expect(header.attributes[0]?.values).toEqual(["Not Placed", "Placed"]);
  });

  it("parses a very long nominal list in linear time", () => {
    const values = Array.from({ length: 40_000 }, (_, i) => `v${i}`).join(",");
    const started = Date.now();
    const { header } = parseArff(`@relation r\n@attribute k {${values}}\n@data\nv39999\n`);
    expect(header.attributes[0]?.values).toHaveLength(40_000);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe("arff: carriage returns", () => {
  it("keeps a lone carriage return inside a quoted value", () => {
    expect(parseArff(`${HEAD}1,'a\rb'\n`).rows[0]?.[1]).toBe("a\rb");
  });

  it("treats CRLF split across chunks like LF", () => {
    const rows: unknown[] = [];
    const p = new ArffStreamParser((r) => rows.push(r));
    for (const chunk of [HEAD.replace(/\n/g, "\r\n"), "1,'x'\r", "\n2,'y'\r", "\n"]) p.push(chunk);
    p.end();
    expect(rows).toEqual([
      [1, "x"],
      [2, "y"],
    ]);
  });
});

describe("arff: limits", () => {
  it("rejects a field longer than the limit", () => {
    const p = new ArffStreamParser(() => {}, { maxFieldLength: 10 });
    expect(() => {
      p.push(`${HEAD}1,'${"x".repeat(11)}'\n`);
      p.end();
    }).toThrow(ArffParseError);
  });

  it("rejects an unclosed quote at the field limit, without waiting for the end of the file", () => {
    const p = new ArffStreamParser(() => {}, { maxFieldLength: 10 });
    p.push(HEAD);
    expect(() => p.push(`1,'${"x".repeat(50)}`)).toThrow(/too long/);
  });

  it("rejects a header line longer than the limit", () => {
    const p = new ArffStreamParser(() => {}, { maxHeaderLineLength: 20 });
    expect(() => p.push(`@relation ${"r".repeat(30)}\n`)).toThrow(ArffParseError);
  });

  it("rejects more attributes than the limit", () => {
    const p = new ArffStreamParser(() => {}, { maxAttributes: 2 });
    expect(() => p.push("@relation r\n@attribute a numeric\n@attribute b numeric\n@attribute c numeric\n")).toThrow(
      /attributes/,
    );
  });
});

describe("arff: linear time on long values (security re-review)", () => {
  it("rejects a long digit run followed by a letter quickly", () => {
    const started = Date.now();
    expect(() => parseArff(`${HEAD}${"1".repeat(200_000)}x,a\n`)).toThrow(ArffParseError);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("reads a long unquoted first field quickly", () => {
    const text = "@relation r\n@attribute s string\n@attribute n numeric\n@data\n" + "y".repeat(400_000) + ",1\n";
    const started = Date.now();
    expect(parseArff(text).rows[0]?.[1]).toBe(1);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("rejects a row whose values together pass the per-row limit", () => {
    const p = new ArffStreamParser(() => {}, { maxFieldLength: 10, maxRecordLength: 25 });
    p.push(HEAD.replace("@data", "@attribute t string\n@attribute u string\n@data"));
    expect(() => p.push(`1,'${"a".repeat(9)}','${"b".repeat(9)}','${"c".repeat(9)}'\n`)).toThrow(/row is too long/);
  });

  it("rejects a header whose lines together pass the header limit", () => {
    const p = new ArffStreamParser(() => {}, { maxHeaderLineLength: 100, maxHeaderLength: 150 });
    expect(() =>
      p.push(
        "@relation r\n" + Array.from({ length: 10 }, (_, i) => `@attribute a${i} {${"v,".repeat(20)}w}`).join("\n"),
      ),
    ).toThrow(/header is too long/);
  });
});
