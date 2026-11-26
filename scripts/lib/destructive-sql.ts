/**
 * Finds destructive statements in a migration (migration rules: additive only).
 * Reports DROP, TRUNCATE, ALTER ... DROP, RENAME, column type changes, turning row-level security
 * off, and DELETE / UPDATE without a top-level WHERE (including inside WITH clauses). MERGE, CREATE
 * RULE and EXECUTE of a non-literal inside a body are reported as NEEDS_REVIEW.
 *
 * Comments, quoted strings and quoted identifiers are ignored. Dollar-quoted bodies
 * ($$ ... $$, $tag$ ... $tag$) are scanned too, because a DO block or a function can hide a DROP,
 * and so are single-quoted DO and function bodies, and string literals passed to EXECUTE.
 * Known limit: SQL assembled from pieces (EXECUTE 'DR' || 'OP ...') is only caught as NEEDS_REVIEW
 * when the EXECUTE argument does not start with a literal.
 * It is a guard, not a parser: when in doubt it reports, and a reviewer decides.
 *
 * `splitStatements` is the one SQL splitter used by every script in this folder.
 */

export type FindingKind =
  | "DROP"
  | "TRUNCATE"
  | "ALTER_DROP"
  | "RENAME"
  | "ALTER_COLUMN_TYPE"
  | "DISABLE_RLS"
  | "DELETE_WITHOUT_WHERE"
  | "UPDATE_WITHOUT_WHERE"
  | "NEEDS_REVIEW";

export type Finding = { kind: FindingKind; line: number; statement: string };

/** One top-level statement. `code` is the masked text (comments, strings, identifiers blanked). */
export type Statement = { code: string; raw: string; offset: number; line: number; firstWord: string };

type Span = { start: number; end: number };
type Masked = { code: string; bodies: Span[]; strings: Span[] };
type Located = Finding & { offset: number };

const DOLLAR_TAG = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/;
const BODY_KEYWORD = /\b(DROP|TRUNCATE|ALTER|DELETE|UPDATE|WITH)\b/gi;

/**
 * Returns the same text with comments, strings and quoted identifiers replaced by spaces
 * (newlines kept, so offsets and line numbers still match). Dollar-quoted bodies are blanked
 * too; their spans are returned so they can be scanned separately. String spans are returned
 * so literals passed to EXECUTE can be scanned.
 */
function mask(sql: string): Masked {
  const out = sql.split("");
  const bodies: Span[] = [];
  const strings: Span[] = [];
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
      strings.push({ start: i + 1, end: Math.max(i + 1, j - 1) });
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
      out[i] = "x"; // a quoted identifier still counts as one word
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
  return { code: out.join(""), bodies, strings };
}

function lineAt(text: string, offset: number): number {
  let line = 1;
  for (let k = 0; k < offset; k++) if (text[k] === "\n") line++;
  return line;
}

/** Splits masked code on `;` and yields each piece with its offset. */
function* pieces(code: string): Generator<{ text: string; offset: number }> {
  let start = 0;
  for (let k = 0; k <= code.length; k++) {
    if (k === code.length || code[k] === ";") {
      yield { text: code.slice(start, k), offset: start };
      start = k + 1;
    }
  }
}

/** Top-level statements of `sql`, skipping empty ones and comment-only ones. */
export function splitStatements(sql: string): Statement[] {
  const { code } = mask(sql);
  const result: Statement[] = [];
  for (const { text, offset } of pieces(code)) {
    const lead = text.search(/\S/);
    if (lead === -1) continue;
    const start = offset + lead;
    result.push({
      code: text.slice(lead),
      raw: sql.slice(start, offset + text.length).trim(),
      offset: start,
      line: lineAt(sql, start),
      firstWord: (/^[A-Za-z]+/.exec(text.slice(lead))?.[0] ?? "").toUpperCase(),
    });
  }
  return result;
}

/** The text with everything inside parentheses blanked, so only top-level words remain. */
function topLevel(code: string): string {
  let depth = 0;
  let out = "";
  for (const ch of code) {
    if (ch === "(") depth++;
    out += depth > 0 ? " " : ch;
    if (ch === ")") depth = Math.max(0, depth - 1);
  }
  return out;
}

/** The text from the start up to the ")" that closes the group it sits in (or the end). */
function untilGroupCloses(code: string): string {
  let depth = 0;
  for (let k = 0; k < code.length; k++) {
    if (code[k] === "(") depth++;
    else if (code[k] === ")") {
      if (depth === 0) return code.slice(0, k);
      depth--;
    }
  }
  return code;
}

const isUpsertUpdate = (before: string) => /\bDO\s+$/i.test(before);

/** Classifies masked text that starts with a keyword. Returns [relative offset, kind] pairs. */
function classify(code: string): Array<[number, FindingKind]> {
  const first = (/^[A-Za-z]+/.exec(code)?.[0] ?? "").toUpperCase();
  const has = (pattern: RegExp) => pattern.test(code);
  if (first === "DROP") return [[0, "DROP"]];
  if (first === "TRUNCATE") return [[0, "TRUNCATE"]];
  if (first === "ALTER") {
    if (has(/\bDROP\b/i)) return [[0, "ALTER_DROP"]];
    if (has(/\b(DISABLE|NO\s+FORCE)\s+ROW\s+LEVEL\s+SECURITY\b/i)) return [[0, "DISABLE_RLS"]];
    if (has(/\bRENAME\b/i)) return [[0, "RENAME"]];
    // ALTER TABLE t ALTER [COLUMN] c [SET DATA] TYPE ...; the COLUMN keyword is optional.
    const isTable = /^ALTER\s+TABLE\b/i.test(code);
    if (isTable && has(/\bALTER\s+(COLUMN\s+)?(?!TYPE\b)\S+\s+(SET\s+DATA\s+)?TYPE\b/i)) {
      return [[0, "ALTER_COLUMN_TYPE"]];
    }
    return [];
  }
  if (first === "MERGE") return [[0, "NEEDS_REVIEW"]];
  if (first === "CREATE" && has(/^CREATE\s+(OR\s+REPLACE\s+)?RULE\b/i)) return [[0, "NEEDS_REVIEW"]];
  if (first === "DELETE" || first === "UPDATE") {
    // Only a WHERE outside parentheses limits the rows; one inside a subquery does not.
    if (/\bWHERE\b/i.test(topLevel(code))) return [];
    return [[0, first === "DELETE" ? "DELETE_WITHOUT_WHERE" : "UPDATE_WITHOUT_WHERE"]];
  }
  if (first === "WITH") {
    // Data-modifying CTEs, and a DELETE/UPDATE after the WITH list, are judged on their own.
    const found: Array<[number, FindingKind]> = [];
    for (const m of code.matchAll(/\b(DELETE|UPDATE)\b/gi)) {
      const at = m.index ?? 0;
      if (isUpsertUpdate(code.slice(0, at))) continue;
      for (const [, kind] of classify(untilGroupCloses(code.slice(at)))) found.push([at, kind]);
    }
    return found;
  }
  return [];
}

/**
 * Scans `sql`. At top level a statement is judged by its first keyword. Inside a dollar-quoted
 * body (`inBody`), PL/pgSQL wraps statements in BEGIN/IF/LOOP, so each piece is judged from
 * each destructive-looking keyword instead.
 */
function scan(sql: string, base: number, fullText: string, inBody: boolean): Located[] {
  const { code, bodies, strings } = mask(sql);
  const found: Located[] = [];
  const add = (at: number, kind: FindingKind, text: string) =>
    found.push({ kind, offset: base + at, line: lineAt(fullText, base + at), statement: text.trim() });

  for (const { text, offset } of pieces(code)) {
    if (!inBody) {
      const lead = text.search(/\S/);
      if (lead === -1) continue;
      const stmt = text.slice(lead);
      for (const [rel, kind] of classify(stmt)) {
        add(offset + lead + rel, kind, sql.slice(offset + lead, offset + text.length));
      }
      // Single-quoted bodies: DO '...' and CREATE FUNCTION ... AS '...' are code, not data.
      const isDo = /^DO\b/i.test(stmt);
      const isRoutine = /^CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\b/i.test(stmt);
      if (isDo || isRoutine) {
        for (const str of strings) {
          if (str.start < offset || str.end > offset + text.length) continue;
          if (isRoutine && !/\bAS\s*$/i.test(code.slice(offset, str.start - 1))) continue;
          found.push(...scan(sql.slice(str.start, str.end).replace(/''/g, "'"), base + str.start, fullText, true));
        }
      }
      continue;
    }
    for (const m of text.matchAll(BODY_KEYWORD)) {
      const at = m.index ?? 0;
      if (isUpsertUpdate(text.slice(0, at))) continue;
      for (const [rel, kind] of classify(text.slice(at))) {
        add(offset + at + rel, kind, sql.slice(offset + at, offset + text.length));
      }
      break;
    }
  }
  if (inBody) {
    // EXECUTE of anything that does not start with a literal cannot be checked: report it.
    for (const m of code.matchAll(/\bEXECUTE\b/gi)) {
      const at = m.index ?? 0;
      const rest = sql.slice(at + m[0].length).trimStart();
      if (!/^([eE]?'|\$|format\s*\(\s*([eE]?'|\$))/i.test(rest)) {
        add(at, "NEEDS_REVIEW", sql.slice(at, at + 60).split("\n")[0] ?? "EXECUTE");
      }
    }
    // EXECUTE 'DROP TABLE x', EXECUTE E'...' and EXECUTE format('DROP TABLE %I', ...): scan the literal.
    for (const s of strings) {
      if (/\bEXECUTE\s*(format\s*\(\s*)?[eE]?$/i.test(code.slice(0, s.start - 1))) {
        found.push(...scan(sql.slice(s.start, s.end).replace(/''/g, "'"), base + s.start, fullText, true));
      }
    }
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
