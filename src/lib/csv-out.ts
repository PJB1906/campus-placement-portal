/**
 * Writes CSV for downloads (RFC 4180, CRLF line ends). Text that a spreadsheet would run as a
 * formula (starting with =, +, - or @, after any spaces, or with a tab or a carriage return) gets a ' in front, so opening the
 * file can't run anything. Numbers are written as they are.
 */

export type CsvCell = string | number | null;

/** Leading spaces are skipped too: some spreadsheets trim them before reading the cell. */
const FORMULA_START = /^(\s*[=+\-@]|[\t\r])/;

function cell(value: CsvCell): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: string[], rows: CsvCell[][]): string {
  return [header, ...rows].map((row) => row.map(cell).join(",") + "\r\n").join("");
}
