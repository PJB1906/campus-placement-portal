/**
 * The only place in the app allowed to write logs.
 * Everything passed in is redacted first: URL credentials (user:pass@), email
 * addresses and Indian phone numbers inside any string, and the whole value
 * under keys that hold personal data or secrets. Output is one JSON line per
 * call, and a log call never throws.
 */

// scheme://user:pass@ -- greedy up to the last "@" before a "/" or whitespace,
// so passwords containing "@" or other symbols are fully covered.
const URL_CREDENTIALS = /\b([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/]*@/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Optional +91 or 0 prefix, then a 10-digit mobile number starting 6-9, written
// as 10 digits, 5 + 5, or 3 + 3 + 4. Not part of a longer digit run.
const PHONE = /(?<![\d+])(?:\+91[\s-]?|0)?[6-9](?:\d{4}[\s-]?\d{5}|\d{2}[\s-]\d{3}[\s-]\d{4})(?!\d)/g;

// Keys are compared after lowercasing and removing "_" and "-".
// A key is sensitive if it contains one of these words...
const SENSITIVE_PARTS = ["password", "secret", "token", "cookie", "email", "phone", "mobile", "session"];
// ...ends with one of these (studentName, privateKey, homeAddress)...
const SENSITIVE_SUFFIXES = ["name", "key", "address"];
// ...or is exactly one of these.
const SENSITIVE_KEYS = new Set([
  "authorization",
  "dob",
  "dateofbirth",
  "rollno",
  "rollnumber",
  "connectionstring",
  "databaseurl",
]);

function isSensitiveKey(key: string): boolean {
  const k = key.toLowerCase().replace(/[_-]/g, "");
  return (
    SENSITIVE_KEYS.has(k) ||
    SENSITIVE_PARTS.some((part) => k.includes(part)) ||
    SENSITIVE_SUFFIXES.some((suffix) => k.endsWith(suffix))
  );
}

function redactString(s: string): string {
  return s.replace(URL_CREDENTIALS, "$1[credentials]@").replace(EMAIL, "[email]").replace(PHONE, "[phone]");
}

function redactEntries(entries: Iterable<[string, unknown]>, seen: WeakSet<object>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, inner] of entries) {
    out[key] = isSensitiveKey(key) ? "[redacted]" : redact(inner, seen);
  }
  return out;
}

/**
 * Returns a redacted, JSON-safe copy. `seen` holds only the objects on the
 * current path, so a real cycle becomes "[circular]" but an object referenced
 * twice is logged in full both times.
 */
export function redact(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === "string") return redactString(value);
  if (typeof value === "bigint") return value.toString();
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "[invalid date]" : value.toISOString();
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  try {
    if (value instanceof Error) return { name: value.name, message: redactString(value.message) };
    if (Array.isArray(value)) return value.map((item) => redact(item, seen));
    if (value instanceof Set) return [...value].map((item) => redact(item, seen));
    if (value instanceof Map)
      return redactEntries(
        [...value].map(([k, v]) => [String(k), v]),
        seen,
      );
    return redactEntries(Object.entries(value), seen);
  } finally {
    seen.delete(value);
  }
}

type Level = "debug" | "info" | "warn" | "error";

export function createLogger(scope: string) {
  const write = (level: Level, msg: string, ctx?: Record<string, unknown>) => {
    const base = { at: new Date().toISOString(), level, scope, msg: redactString(msg) };
    let line: string;
    try {
      line = JSON.stringify({ ...base, ...(ctx === undefined ? {} : { ctx: redact(ctx) }) });
    } catch {
      // A value's own toJSON threw. Log the line without the context rather than crash the caller.
      line = JSON.stringify({ ...base, ctx: "[unserialisable]" });
    }
    console[level](line);
  };
  return {
    debug: (msg: string, ctx?: Record<string, unknown>) => write("debug", msg, ctx),
    info: (msg: string, ctx?: Record<string, unknown>) => write("info", msg, ctx),
    warn: (msg: string, ctx?: Record<string, unknown>) => write("warn", msg, ctx),
    error: (msg: string, ctx?: Record<string, unknown>) => write("error", msg, ctx),
  };
}
