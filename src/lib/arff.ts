/**
 * A small streaming parser for ARFF files (the format OpenML publishes with an md5 checksum).
 * It reads text in chunks of any size, so a 500 MB file never has to sit in memory as one string.
 *
 * Supported: comments (%), @relation, @attribute with numeric/real/integer, string, date and
 * nominal {a, b} types, quoted values with \' \" \\ \n \t \r escapes, quoted values spanning
 * several lines, and ? for missing values. Not supported (rejected with an error): sparse rows
 * and relational attributes.
 */

export type ArffAttribute = { name: string; type: "numeric" | "string" | "date" | "nominal"; values?: string[] };
export type ArffValue = string | number | null;
export type ArffHeader = { relation: string; attributes: ArffAttribute[] };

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

/** Reads a possibly quoted token at the start of `s`. Returns the token and the rest. */
function readToken(s: string, line: number): { token: string; rest: string } {
  const text = s.trimStart();
  const q = text[0];
  if (q === "'" || q === '"') {
    let out = "";
    for (let i = 1; i < text.length; i++) {
      const c = text[i] ?? "";
      if (c === "\\" && i + 1 < text.length) {
        const e = text[++i] ?? "";
        out += ESCAPES[e] ?? e;
      } else if (c === q) {
        return { token: out, rest: text.slice(i + 1) };
      } else out += c;
    }
    throw new ArffParseError("unterminated quote in header", line);
  }
  const m = /^\S+/.exec(text);
  return { token: m?.[0] ?? "", rest: text.slice(m?.[0].length ?? 0) };
}

/** Splits the inside of a nominal {a, 'b c'} list. */
function nominalValues(inner: string, line: number): string[] {
  const values: string[] = [];
  let rest = inner;
  while (rest.trim().length > 0) {
    const { token, rest: after } = readToken(rest, line);
    let tail = after.trimStart();
    // An unquoted token can include a trailing comma: "a," -> "a".
    let value = token;
    if (!/^['"]/.test(rest.trimStart()) && value.includes(",")) {
      const cut = value.indexOf(",");
      tail = value.slice(cut) + after;
      value = value.slice(0, cut);
      tail = tail.trimStart();
    }
    values.push(value.trim());
    if (tail.startsWith(",")) tail = tail.slice(1);
    rest = tail;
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
  throw new ArffParseError(`attribute ${name} has an unsupported type "${type}"`, line);
}

export class ArffStreamParser {
  private relation = "";
  private attributes: ArffAttribute[] = [];
  private headerDone = false;
  private headerLine = "";
  private line = 1;

  // Data-row state.
  private fields: ArffValue[] = [];
  private field = "";
  private quote: "'" | '"' | null = null;
  private quoted = false;
  private afterQuote = false;
  private escape = false;
  private comment = false;
  private recordLine = 0;
  private rows = 0;

  constructor(private readonly onRow: (row: ArffValue[]) => void) {}

  get header(): ArffHeader | null {
    return this.headerDone ? { relation: this.relation, attributes: this.attributes } : null;
  }

  get rowCount(): number {
    return this.rows;
  }

  push(chunk: string): void {
    for (const c of chunk) {
      if (c === "\r") continue; // CRLF and LF behave the same
      if (this.headerDone) this.dataChar(c);
      else this.headerChar(c);
    }
  }

  end(): void {
    if (!this.headerDone) {
      if (this.headerLine.trim()) this.headerLineDone();
      if (!this.headerDone) throw new ArffParseError("no @data section", this.line);
      return;
    }
    if (this.quote) throw new ArffParseError("unterminated quoted value", this.recordLine || this.line);
    if (this.recordStarted()) this.finishRecord();
  }

  // ---- header ---------------------------------------------------------------------------

  private headerChar(c: string): void {
    if (c === "\n") {
      this.headerLineDone();
      this.line++;
    } else this.headerLine += c;
  }

  private headerLineDone(): void {
    const text = this.headerLine.trim();
    this.headerLine = "";
    if (!text || text.startsWith("%")) return;
    const keyword = (/^@\S+/.exec(text)?.[0] ?? "").toLowerCase();
    const body = text.slice(keyword.length);
    if (keyword === "@relation") this.relation = readToken(body, this.line).token;
    else if (keyword === "@attribute") this.attributes.push(parseAttribute(body, this.line));
    else if (keyword === "@data") {
      if (this.attributes.length === 0) throw new ArffParseError("@data before any @attribute", this.line);
      this.headerDone = true;
    } else throw new ArffParseError(`unexpected line before @data: ${text.slice(0, 40)}`, this.line);
  }

  // ---- data -------------------------------------------------------------------------------

  private recordStarted(): boolean {
    return this.fields.length > 0 || this.field.trim().length > 0 || this.quoted;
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
        this.field += ESCAPES[c] ?? c;
        this.escape = false;
      } else if (c === "\\") this.escape = true;
      else if (c === this.quote) {
        this.quote = null;
        this.afterQuote = true;
      } else {
        if (c === "\n") this.line++;
        this.field += c;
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
      this.field += c;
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
      const n = Number(raw);
      if (raw === "" || !Number.isFinite(n)) {
        throw new ArffParseError(`"${raw.slice(0, 30)}" is not a number (attribute ${attr.name})`, line);
      }
      value = n;
    } else if (attr.type === "nominal") {
      if (!attr.values?.includes(raw)) {
        throw new ArffParseError(`"${raw.slice(0, 30)}" is not a declared value of ${attr.name}`, line);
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
    this.rows++;
    this.onRow(row);
  }
}

export function parseArff(text: string): { header: ArffHeader; rows: ArffValue[][] } {
  const rows: ArffValue[][] = [];
  const parser = new ArffStreamParser((row) => rows.push(row));
  parser.push(text);
  parser.end();
  const header = parser.header;
  if (!header) throw new ArffParseError("no @data section", 1);
  return { header, rows };
}
