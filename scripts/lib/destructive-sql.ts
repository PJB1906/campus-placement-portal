/**
 * Finds destructive statements in a migration (PLAN.md section 5, rule 4):
 * DROP, TRUNCATE, ALTER ... DROP, and DELETE / UPDATE without WHERE.
 *
 * Comments, quoted strings and quoted identifiers are ignored. Dollar-quoted bodies
 * ($$ ... $$, $tag$ ... $tag$) are scanned too, because a DO block or a function can hide a DROP.
 * It is a guard, not a parser: when in doubt it reports, and a reviewer decides.
 */

export type FindingKind = "DROP" | "TRUNCATE" | "ALTER_DROP" | "DELETE_WITHOUT_WHERE" | "UPDATE_WITHOUT_WHERE";

export type Finding = { kind: FindingKind; line: number; statement: string };

type Span = { start: number; end: number };
type Located = Finding & { offset: number };

const DOLLAR_TAG = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/;
const BODY_KEYWORD = /\b(DROP|TRUNCATE|ALTER|DELETE|UPDATE)\b/i;

/**
 * Returns `code`: the same text with comments, strings and quoted identifiers replaced by spaces
 * (newlines kept, so offsets and line numbers still match), plus the spans of dollar-quoted bodies,
 * which are also blanked in `code` and scanned separately.
 */
function mask(sql: string): { code: string; bodies: Span[] } {
  const out = sql.split("");
  const bodies: Span[] = [];
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k++) if (out[k] !== "\n" && out[k] !== "\r") out[k] = " ";
  };
  const n = sql.length;
  let i = 0;
  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      const j = end === -1 ? n : end;
      blank(i, j);
      i = j;
    } else if (c === "/" && next === "*") {
      // Postgres block comments nest.
      let depth = 1;
      let j = i + 2;
      while (j < n && depth > 0) {
        if (sql.startsWith("/*", j)) {
          depth++;
          j += 2;
        } else if (sql.startsWith("*/", j)) {
          depth--;
          j += 2;
        } else j++;
      }
      blank(i, j);
      i = j;
    } else if (c === "'") {
      // E'...' strings allow backslash escapes; all strings allow '' as an escaped quote.
      const escapes = i > 0 && /[eE]/.test(sql[i - 1] ?? "") && !/[\w$]/.test(sql[i - 2] ?? "");
      let j = i + 1;
      while (j < n) {
        if (escapes && sql[j] === "\\") j += 2;
        else if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") {
          j++;
          break;
        } else j++;
      }
      blank(i, j);
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      while (j < n) {
        if (sql[j] === '"' && sql[j + 1] === '"') j += 2;
        else if (sql[j] === '"') {
          j++;
          break;
        } else j++;
      }
      blank(i, j);
      i = j;
    } else if (c === "$" && !/[\w$]/.test(sql[i - 1] ?? "")) {
      const tag = DOLLAR_TAG.exec(sql.slice(i))?.[0];
      if (!tag) {
        i++;
        continue;
      }
      const close = sql.indexOf(tag, i + tag.length);
      const bodyEnd = close === -1 ? n : close;
      const end = close === -1 ? n : close + tag.length;
      bodies.push({ start: i + tag.length, end: bodyEnd });
      blank(i, end);
      i = end;
    } else i++;
  }
  return { code: out.join(""), bodies };
}

function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let k = 0; k < offset; k++) if (text[k] === "\n") line++;
  return line;
}

/** Classifies one statement whose masked text starts at its first keyword. */
function classify(code: string): FindingKind | null {
  const first = /^[A-Za-z]+/.exec(code)?.[0]?.toUpperCase();
  const has = (word: string) => new RegExp(`\\b${word}\\b`, "i").test(code);
  if (first === "DROP") return "DROP";
  if (first === "TRUNCATE") return "TRUNCATE";
  if (first === "ALTER" && has("DROP")) return "ALTER_DROP";
  if (first === "DELETE" && !has("WHERE")) return "DELETE_WITHOUT_WHERE";
  if (first === "UPDATE" && !has("WHERE")) return "UPDATE_WITHOUT_WHERE";
  return null;
}

/** Splits masked code on `;` and yields each piece with its offset. */
function* statements(code: string): Generator<{ text: string; offset: number }> {
  let start = 0;
  for (let k = 0; k <= code.length; k++) {
    if (k === code.length || code[k] === ";") {
      yield { text: code.slice(start, k), offset: start };
      start = k + 1;
    }
  }
}

/**
 * Scans `sql`. At top level a statement is judged by its first keyword. Inside a dollar-quoted
 * body (`inBody`), PL/pgSQL wraps statements in BEGIN/IF/LOOP, so each piece is judged from the
 * first destructive-looking keyword instead.
 */
function scan(sql: string, base: number, fullText: string, inBody: boolean): Located[] {
  const { code, bodies } = mask(sql);
  const found: Located[] = [];
  for (const { text, offset } of statements(code)) {
    const start = inBody ? text.search(BODY_KEYWORD) : text.search(/\S/);
    if (start === -1) continue;
    const kind = classify(text.slice(start));
    if (!kind) continue;
    const at = base + offset + start;
    found.push({
      kind,
      offset: at,
      line: lineAt(fullText, at),
      statement: sql.slice(offset + start, offset + text.length).trim(),
    });
  }
  for (const body of bodies) {
    found.push(...scan(sql.slice(body.start, body.end), base + body.start, fullText, true));
  }
  return found;
}

export function findDestructiveStatements(sql: string): Finding[] {
  return scan(sql, 0, sql, false)
    .sort((a, b) => a.offset - b.offset)
    .map(({ kind, line, statement }) => ({ kind, line, statement }));
}
