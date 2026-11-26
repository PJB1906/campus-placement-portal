/**
 * Shared connection settings for scripts. Local servers use plain connections; Supabase uses TLS
 * verified against its own root CA (DB_CA_CERT_PATH). Verification is never turned off.
 */
import { readFileSync } from "node:fs";
import type { ConnectionOptions } from "node:tls";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalUrl(url: string): boolean {
  const parsed = new URL(url);
  // pg honours host / hostaddr query parameters over the URL host, so a URL with them is never "local".
  for (const key of parsed.searchParams.keys()) {
    if (["host", "hostaddr"].includes(key.toLowerCase())) return false;
  }
  return LOCAL_HOSTS.has(parsed.hostname);
}

// pg lets these URL parameters override the ssl object below (e.g. sslmode=no-verify turns
// certificate checks off, sslmode=require drops our CA), so remote URLs may not carry them.
const SSL_URL_PARAMS = new Set(["ssl", "sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]);

export function sslFor(url: string): false | ConnectionOptions {
  if (isLocalUrl(url)) return false;
  for (const key of new URL(url).searchParams.keys()) {
    if (SSL_URL_PARAMS.has(key.toLowerCase())) {
      throw new Error(`Remove "${key}" from the database URL: TLS settings come from DB_CA_CERT_PATH only.`);
    }
  }
  const caPath = process.env.DB_CA_CERT_PATH;
  return { rejectUnauthorized: true, ...(caPath ? { ca: readFileSync(caPath, "utf8") } : {}) };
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
