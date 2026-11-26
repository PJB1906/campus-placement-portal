/**
 * A small streaming parser for ARFF files (the format OpenML publishes with an md5 checksum).
 * It reads text in chunks of any size, so a 500 MB file never has to sit in memory as one string.
 *
 * Supported: comments (%), @relation, @attribute with numeric/real/integer, string, date and
 * nominal {a, b} types, quoted values with \' \" \\ \n \t \r escapes, quoted values spanning
 * several lines, and ? for missing values. Rejected with an error: sparse rows, relational
 * attributes, and anything over the size limits (per value, per row, per header line, whole header) (so a broken or hostile file fails cleanly
 * instead of exhausting memory). Error messages name the line and attribute, never the value.
 */

export type ArffAttribute = { name: string; type: "numeric" | "string" | "date" | "nominal"; values?: string[] };
export type ArffValue = string | number | null;
export type ArffHeader = { relation: string; attributes: ArffAttribute[] };
export type ArffLimits = {
  maxFieldLength?: number;
  maxRecordLength?: number;
  maxHeaderLineLength?: number;
  maxHeaderLength?: number;
  maxAttributes?: number;
};

export class ArffParseError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`ARFF line ${line}: ${message}`);
    this.name = "ArffParseError";
  }
}

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r" };
// Plain decimal numbers only: rejects hex/binary/octal, "Infinity" and digit separators.
// Written so each character can match only one way, which keeps a failing match linear in length.
const DECIMAL = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;
const DEFAULT_LIMITS = {
  maxFieldLength: 1_000_000,
  maxRecordLength: 5_000_000,
  maxHeaderLineLength: 1_000_000,
  maxHeaderLength: 10_000_000,
  maxAttributes: 10_000,
};

/** Reads a quoted string starting at text[start] (the quote). Returns the value and the index after it. */
function readQuoted(text: string, start: number, line: number): { value: string; end: number } {
  const q = text[start];
  let out = "";
  for (let i = start + 1; i < text.length; i++) {
    const c = text[i] ?? "";
    if (c === "\\" && i + 1 < text.length) {
      const e = text[++i] ?? "";
      out += ESCAPES[e] ?? e;
    } else if (c === q) {
      return { value: out, end: i + 1 };
    } else out += c;
  }
  throw new ArffParseError("unterminated quote in header", line);
}

/** Reads a possibly quoted token at the start of `s`. Returns the token and the rest. */
function readToken(s: string, line: number): { token: string; rest: string } {
  const text = s.trimStart();
  if (text[0] === "'" || text[0] === '"') {
    const { value, end } = readQuoted(text, 0, line);
    return { token: value, rest: text.slice(end) };
  }
  const word = /^\S+/.exec(text)?.[0] ?? "";
  return { token: word, rest: text.slice(word.length) };
}

/** Splits the inside of a nominal {a, 'b c'} list in one pass. Unquoted values run to the next comma. */
function nominalValues(inner: string, line: number): string[] {
  const values: string[] = [];
  let i = 0;
  while (i < inner.length) {
    while (i < inner.length && /\s/.test(inner[i] ?? "")) i++;
    if (i >= inner.length) break;
    const c = inner[i];
    if (c === "'" || c === '"') {
      const { value, end } = readQuoted(inner, i, line);
      values.push(value);
      i = end;
      while (i < inner.length && /\s/.test(inner[i] ?? "")) i++;
      if (i < inner.length && inner[i] !== ",") throw new ArffParseError("text after a quoted nominal value", line);
      i++;
    } else {
      const comma = inner.indexOf(",", i);
      const end = comma === -1 ? inner.length : comma;
      values.push(inner.slice(i, end).trim());
      i = end + 1;
    }
  }
  return values;
}

function parseAttribute(body: string, line: number): ArffAttribute {
  const { token: name, rest } = readToken(body, line);
  if (!name) throw new ArffParseError("attribute without a name", line);
  const type = rest.trim();
  if (type.startsWith("{")) {
    const close = type.lastIndexOf("}");
    if (close === -1) throw new ArffParseError(`nominal attribute ${name} has no closing }`, line);
    return { name, type: "nominal", values: nominalValues(type.slice(1, close), line) };
  }
  const word = (/^\S+/.exec(type)?.[0] ?? "").toLowerCase();
  if (word === "numeric" || word === "real" || word === "integer") return { name, type: "numeric" };
  if (word === "string") return { name, type: "string" };
  if (word === "date") return { name, type: "date" };
  throw new ArffParseError(`attribute ${name} has an unsupported type`, line);
}

export class ArffStreamParser {
  private relation = "";
  private attributes: ArffAttribute[] = [];
  private nominalSets: (Set<string> | null)[] = [];
  private headerDone = false;
  private headerLine = "";
  private headerLength = 0;
  private line = 1;
  private pendingCR = false;
  private readonly limits: Required<ArffLimits>;

  // Data-row state.
  private fields: ArffValue[] = [];
  private field = "";
  private quote: "'" | '"' | null = null;
  private quoted = false;
  private afterQuote = false;
  private escape = false;
  private comment = false;
  private recordLine = 0;
  private recordLength = 0;
  private rows = 0;

  constructor(
    private readonly onRow: (row: ArffValue[]) => void,
    limits: ArffLimits = {},
  ) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
  }

  get header(): ArffHeader | null {
    return this.headerDone ? { relation: this.relation, attributes: this.attributes } : null;
  }

  get rowCount(): number {
    return this.rows;
  }

  push(chunk: string): void {
    for (const c of chunk) {
      // CRLF counts as one newline, even when split across chunks; a lone CR is kept as data.
      if (this.pendingCR) {
        this.pendingCR = false;
        if (c !== "\n") this.char("\r");
      }
      if (c === "\r") this.pendingCR = true;
      else this.char(c);
    }
  }

  end(): void {
    if (this.pendingCR) {
      this.pendingCR = false;
      this.char("\r");
    }
    if (!this.headerDone) {
      if (this.headerLine.trim()) this.headerLineDone();
      if (!this.headerDone) throw new ArffParseError("no @data section", this.line);
      return;
    }
    if (this.quote) throw new ArffParseError("unterminated quoted value", this.recordLine || this.line);
    if (this.recordStarted()) this.finishRecord();
  }

  private char(c: string): void {
    if (this.headerDone) this.dataChar(c);
    else this.headerChar(c);
  }

  // ---- header ---------------------------------------------------------------------------

  private headerChar(c: string): void {
    if (c === "\n") {
      this.headerLineDone();
      this.line++;
      return;
    }
    this.headerLine += c;
    if (this.headerLine.length > this.limits.maxHeaderLineLength) {
      throw new ArffParseError("header line is too long", this.line);
    }
    if (++this.headerLength > this.limits.maxHeaderLength) {
      throw new ArffParseError("header is too long", this.line);
    }
  }

  private headerLineDone(): void {
    const text = this.headerLine.trim();
    this.headerLine = "";
    if (!text || text.startsWith("%")) return;
    const keyword = (/^@\S+/.exec(text)?.[0] ?? "").toLowerCase();
    const body = text.slice(keyword.length);
    if (keyword === "@relation") this.relation = readToken(body, this.line).token;
    else if (keyword === "@attribute") {
      if (this.attributes.length >= this.limits.maxAttributes) {
        throw new ArffParseError(`more than ${this.limits.maxAttributes} attributes`, this.line);
      }
      this.attributes.push(parseAttribute(body, this.line));
    } else if (keyword === "@data") {
      if (this.attributes.length === 0) throw new ArffParseError("@data before any @attribute", this.line);
      this.nominalSets = this.attributes.map((a) => (a.values ? new Set(a.values) : null));
      this.headerDone = true;
    } else throw new ArffParseError("unexpected line before @data", this.line);
  }

  // ---- data -------------------------------------------------------------------------------

  private recordStarted(): boolean {
    // Leading spaces are skipped before a record starts, so a non-empty field means it has started.
    return this.fields.length > 0 || this.field.length > 0 || this.quoted;
  }

  private append(c: string): void {
    this.field += c;
    if (this.field.length > this.limits.maxFieldLength) {
      throw new ArffParseError("value is too long", this.recordLine || this.line);
    }
    if (++this.recordLength > this.limits.maxRecordLength) {
      throw new ArffParseError("row is too long", this.recordLine || this.line);
    }
  }

  private dataChar(c: string): void {
    if (this.comment) {
      if (c === "\n") {
        this.comment = false;
        this.line++;
      }
      return;
    }
    if (this.quote) {
      if (this.escape) {
        this.append(ESCAPES[c] ?? c);
        this.escape = false;
      } else if (c === "\\") this.escape = true;
      else if (c === this.quote) {
        this.quote = null;
        this.afterQuote = true;
      } else {
        if (c === "\n") this.line++;
        this.append(c);
      }
      return;
    }
    if (!this.recordStarted()) {
      if (c === " " || c === "\t") return;
      if (c === "\n") {
        this.line++;
        return;
      }
      if (c === "%") {
        this.comment = true;
        return;
      }
      if (c === "{") throw new ArffParseError("sparse ARFF rows are not supported", this.line);
      this.recordLine = this.line;
    }
    if (c === ",") {
      this.finishField();
    } else if (c === "\n") {
      this.finishRecord();
      this.line++;
    } else if (this.afterQuote) {
      if (c !== " " && c !== "\t") throw new ArffParseError("unexpected text after a quoted value", this.line);
    } else if ((c === "'" || c === '"') && this.field.trim() === "") {
      this.quote = c;
      this.quoted = true;
      this.field = "";
    } else {
      this.append(c);
    }
  }

  private finishField(): void {
    const index = this.fields.length;
    const attr = this.attributes[index];
    const line = this.recordLine || this.line;
    if (!attr) throw new ArffParseError(`row has more than ${this.attributes.length} values`, line);
    const raw = this.quoted ? this.field : this.field.trim();
    let value: ArffValue;
    if (!this.quoted && raw === "?") value = null;
    else if (attr.type === "numeric") {
      if (!DECIMAL.test(raw)) throw new ArffParseError(`value of ${attr.name} is not a number`, line);
      value = Number(raw);
    } else if (attr.type === "nominal") {
      if (!this.nominalSets[index]?.has(raw)) {
        throw new ArffParseError(`value of ${attr.name} is not one of its declared values`, line);
      }
      value = raw;
    } else value = raw;
    this.fields.push(value);
    this.field = "";
    this.quoted = false;
    this.afterQuote = false;
  }

  private finishRecord(): void {
    this.finishField();
    const line = this.recordLine || this.line;
    if (this.fields.length !== this.attributes.length) {
      throw new ArffParseError(`row has ${this.fields.length} values, expected ${this.attributes.length}`, line);
    }
    const row = this.fields;
    this.fields = [];
    this.recordLine = 0;
    this.recordLength = 0;
    this.rows++;
    this.onRow(row);
  }
}

export function parseArff(text: string, limits: ArffLimits = {}): { header: ArffHeader; rows: ArffValue[][] } {
  const rows: ArffValue[][] = [];
  const parser = new ArffStreamParser((row) => rows.push(row), limits);
  parser.push(text);
  parser.end();
  const header = parser.header;
  if (!header) throw new ArffParseError("no @data section", 1);
  return { header, rows };
}
