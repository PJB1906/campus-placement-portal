/**
 * Minimal RFC 4180 CSV reader for the small Mendeley cross-check file.
 * Double-quoted fields may hold commas, newlines and "" (an escaped quote). CRLF or LF.
 * Completely empty lines are skipped. Fields are not trimmed.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let rowHasContent = false;
  let line = 1;
  let quoteLine = 0;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    if (rowHasContent) rows.push(row);
    row = [];
    rowHasContent = false;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "\n") line++;
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else field += c;
      continue;
    }
    if (c === '"' && field === "") {
      // A quote only opens a quoted field at the start of the field; elsewhere it is plain text.
      inQuotes = true;
      quoteLine = line;
      rowHasContent = true;
    } else if (c === ",") {
      endField();
      rowHasContent = true;
    } else if (c === "\r") {
      // ignored; \n ends the row
    } else if (c === "\n") {
      endRow();
    } else {
      field += c;
      rowHasContent = true;
    }
  }
  if (inQuotes) throw new Error(`CSV line ${quoteLine}: a quoted field is never closed`);
  if (rowHasContent) endRow();
  return rows;
}
