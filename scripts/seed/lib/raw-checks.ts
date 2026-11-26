/**
 * Checks a downloaded raw file: present, expected columns in order, expected row count.
 * ARFF files are streamed, so large files never sit in memory as one string; CSV files are small.
 */
import { createReadStream, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { ArffParseError, ArffStreamParser } from "../../../src/lib/arff";
import { parseCsv } from "./csv";

export type ExpectedFile = {
  id: string;
  path: string;
  format: "arff" | "csv";
  columns: string[];
  rows: number;
  licence: string;
};

export type CheckResult = { id: string; ok: boolean; problems: string[]; rows: number | null };

function compareColumns(actual: string[], expected: string[]): string | null {
  if (actual.length === expected.length && actual.every((c, i) => c === expected[i])) return null;
  return `columns differ: expected [${expected.join(", ")}], found [${actual.join(", ")}]`;
}

async function readArff(path: string): Promise<{ columns: string[]; rows: number }> {
  const parser = new ArffStreamParser(() => {});
  const stream = createReadStream(path, { encoding: "utf8", highWaterMark: 1 << 20 });
  for await (const chunk of stream) parser.push(chunk as string);
  parser.end();
  return { columns: parser.header?.attributes.map((a) => a.name) ?? [], rows: parser.rowCount };
}

async function readCsv(path: string): Promise<{ columns: string[]; rows: number }> {
  const rows = parseCsv(await readFile(path, "utf8"));
  return { columns: rows[0] ?? [], rows: Math.max(0, rows.length - 1) };
}

export async function checkRawFile(expected: ExpectedFile): Promise<CheckResult> {
  const base = { id: expected.id };
  if (!existsSync(expected.path)) {
    return { ...base, ok: false, rows: null, problems: [`file is missing: ${expected.path}`] };
  }
  let found: { columns: string[]; rows: number };
  try {
    found = expected.format === "arff" ? await readArff(expected.path) : await readCsv(expected.path);
  } catch (err) {
    // ArffParseError messages already start with "ARFF line N:".
    const message = err instanceof ArffParseError ? err.message : `could not parse: ${(err as Error).message}`;
    return { ...base, ok: false, rows: null, problems: [message] };
  }
  const problems: string[] = [];
  const columnProblem = compareColumns(found.columns, expected.columns);
  if (columnProblem) problems.push(columnProblem);
  if (found.rows !== expected.rows) problems.push(`expected ${expected.rows} rows, found ${found.rows}`);
  return { ...base, ok: problems.length === 0, rows: found.rows, problems };
}
