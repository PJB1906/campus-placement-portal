/**
 * The only place in the app allowed to write logs.
 * Everything passed in is redacted first: URL credentials (user:pass@), email
 * addresses and Indian phone numbers inside any string, and the whole value
 * under keys that hold personal data or secrets. Output is one JSON line per call.
 */

// scheme://user:pass@ -- greedy up to the last "@" before a "/" or whitespace,
// so passwords containing "@" or other symbols are fully covered.
const URL_CREDENTIALS = /\b([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/]*@/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Optional +91 or 0 prefix, then a 10-digit mobile number starting 6-9,
// optionally written as 5 + 5 digits. Not part of a longer digit run.
const PHONE = /(?<![\d+])(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;

// Compared after lowercasing and removing "_" and "-".
const SENSITIVE_KEYS = new Set([
  "email",
  "phone",
  "phonenumber",
  "mobile",
  "name",
  "fullname",
  "firstname",
  "lastname",
  "password",
  "token",
  "accesstoken",
  "refreshtoken",
  "apikey",
  "secret",
  "authorization",
  "cookie",
  "setcookie",
  "session",
  "username",
  "dob",
  "dateofbirth",
  "address",
  "rollno",
  "rollnumber",
  "connectionstring",
  "databaseurl",
  "key",
  "privatekey",
]);

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEYS.has(key.toLowerCase().replace(/[_-]/g, ""));
}

function redactString(s: string): string {
  return s.replace(URL_CREDENTIALS, "$1[credentials]@").replace(EMAIL, "[email]").replace(PHONE, "[phone]");
}

export function redact(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === "string") return redactString(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);

  if (value instanceof Error) {
    return { name: value.name, message: redactString(value.message) };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] = isSensitiveKey(key) ? "[redacted]" : redact(inner, seen);
  }
  return out;
}

type Level = "debug" | "info" | "warn" | "error";

export function createLogger(scope: string) {
  const write = (level: Level, msg: string, ctx?: Record<string, unknown>) => {
    const line = JSON.stringify({
      at: new Date().toISOString(),
      level,
      scope,
      msg: redactString(msg),
      ...(ctx === undefined ? {} : { ctx: redact(ctx) }),
    });
    console[level](line);
  };
  return {
    debug: (msg: string, ctx?: Record<string, unknown>) => write("debug", msg, ctx),
    info: (msg: string, ctx?: Record<string, unknown>) => write("info", msg, ctx),
    warn: (msg: string, ctx?: Record<string, unknown>) => write("warn", msg, ctx),
    error: (msg: string, ctx?: Record<string, unknown>) => write("error", msg, ctx),
  };
}
