/**
 * Shared connection settings for scripts. Local servers use plain connections; Supabase uses TLS
 * verified against its own root CA (DB_CA_CERT or DB_CA_CERT_PATH). Verification is never turned off.
 */
import { X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import type { ConnectionOptions } from "node:tls";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Reads a database URL. The standard error for one that can't be read repeats it, password included, and a host
 * writes errors to its log. So this one says what to look for and nothing about the value.
 *
 * An @ after the host means that the password was cut in two: with a raw @ and then a #, / or ? in it, its second
 * part would be taken for the host name, and connection errors show that name.
 */
function parseDatabaseUrl(url: string): URL {
  const parsed = URL.canParse(url) ? new URL(url) : null;
  if (parsed && !(parsed.pathname + parsed.search + parsed.hash).includes("@")) return parsed;
  throw new Error(
    "The database URL can't be read. Look for quotes around it, or for @, #, / or ? in the password (they must be percent-encoded).",
  );
}

export function isLocalUrl(url: string): boolean {
  const parsed = parseDatabaseUrl(url);
  // pg honours host / hostaddr query parameters over the URL host, so a URL with them is never "local".
  for (const key of parsed.searchParams.keys()) {
    if (["host", "hostaddr"].includes(key.toLowerCase())) return false;
  }
  return LOCAL_HOSTS.has(parsed.hostname);
}

// pg lets these URL parameters override the ssl object below (e.g. sslmode=no-verify turns
// certificate checks off, sslmode=require and sslnegotiation=direct drop our CA), so remote URLs may not carry them.
const SSL_URL_PARAMS = new Set([
  "ssl",
  "sslmode",
  "sslrootcert",
  "sslcert",
  "sslkey",
  "uselibpqcompat",
  "sslnegotiation",
]);

/**
 * The database's root certificate: as text on a host that has no files to read, or else from a file. Node ignores
 * a damaged certificate without a word, and then every connection fails for no visible reason, so it is read here.
 */
function rootCertificate(): string | undefined {
  const text = process.env.DB_CA_CERT;
  const path = process.env.DB_CA_CERT_PATH;
  if (text && path) throw new Error("Set DB_CA_CERT or DB_CA_CERT_PATH, not both.");
  const certificate = text || (path ? readFileSync(path, "utf8") : undefined);
  if (certificate !== undefined && !isCertificate(certificate)) {
    const source = text ? "DB_CA_CERT" : "The file in DB_CA_CERT_PATH";
    throw new Error(`${source} is not a certificate. Copy all of it, line breaks included.`);
  }
  return certificate;
}

function isCertificate(text: string): boolean {
  try {
    return Boolean(new X509Certificate(text));
  } catch {
    return false;
  }
}

export function sslFor(url: string): false | ConnectionOptions {
  if (isLocalUrl(url)) return false;
  for (const key of parseDatabaseUrl(url).searchParams.keys()) {
    if (SSL_URL_PARAMS.has(key.toLowerCase())) {
      throw new Error(
        `Remove "${key}" from the database URL: TLS settings come from DB_CA_CERT or DB_CA_CERT_PATH only.`,
      );
    }
  }
  const ca = rootCertificate();
  return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
}

/** An error description safe to print: no URLs, credentials, Supabase hosts or pooler user names. */
export function describeError(err: unknown): string {
  const e = (err ?? {}) as { code?: string; message?: string };
  const message = (e.message ?? "")
    .split("\n")[0]
    ?.replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[url]")
    .replace(/[\w.-]+\.supabase\.(co|com)\b/gi, "[supabase-host]")
    .replace(/postgres\.[a-z0-9]+/gi, "postgres.[project]");
  if (!message) return e.code ?? "unknown error";
  return e.code ? `${e.code}: ${message}` : message;
}
