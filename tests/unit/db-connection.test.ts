import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeError, isLocalUrl, sslFor } from "../../scripts/lib/db-connection";
import { parseVerifyQueries } from "../../scripts/lib/migrations";
import { createThrowawayDatabase } from "../../scripts/lib/throwaway-db";

// All hosts, users and passwords below are made up.

describe("isLocalUrl", () => {
  it.each([
    "postgresql://postgres@localhost:54329/placement_test",
    "postgresql://postgres@127.0.0.1:5432/x",
    "postgresql://postgres@[::1]:5432/x",
  ])("accepts %s", (url) => {
    expect(isLocalUrl(url)).toBe(true);
  });

  it.each([
    "postgresql://u@db.remote.example.test:5432/postgres",
    // pg reads host/hostaddr query parameters and connects there instead of the URL host.
    "postgresql://u@localhost:5432/db?host=remote.example.test",
    "postgresql://u@localhost:5432/db?hostaddr=203.0.113.10",
    "postgresql://u@localhost:5432/db?sslmode=require&HOST=remote.example.test",
  ])("rejects %s", (url) => {
    expect(isLocalUrl(url)).toBe(false);
  });
});

describe("createThrowawayDatabase", () => {
  it("refuses a non-local server before connecting", async () => {
    await expect(createThrowawayDatabase("postgresql://u:pw@db.abcdefgh.supabase.co:5432/postgres")).rejects.toThrow(
      /local server/,
    );
  });
});

describe("describeError", () => {
  it.each([
    [
      "a URL with a password",
      { message: "connect failed: postgresql://postgres:s3cret-pw@db.example.test:5432/x" },
      "s3cret-pw",
    ],
    [
      "a Supabase host",
      { code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND db.abcdefghijkl.supabase.co" },
      "abcdefghijkl",
    ],
    [
      "a pooler user name",
      { code: "28P01", message: 'password authentication failed for user "postgres.abcdefghijkl"' },
      "abcdefghijkl",
    ],
  ])("hides %s", (_label, err, secret) => {
    const text = describeError(err);
    expect(text).not.toContain(secret);
    expect(text.length).toBeGreaterThan(0);
  });

  it("keeps the error code", () => {
    expect(describeError({ code: "28P01", message: "password authentication failed" })).toMatch(/^28P01: /);
  });

  it("falls back when there is no message", () => {
    expect(describeError({})).toBe("unknown error");
  });
});

describe("parseVerifyQueries safety", () => {
  it("accepts single read-only select or with queries", () => {
    expect(
      parseVerifyQueries("-- verify: select true\n-- verify: with x as (select 1) select count(*) = 1 from x"),
    ).toEqual(["select true", "with x as (select 1) select count(*) = 1 from x"]);
  });

  it("ignores keywords inside string literals", () => {
    expect(parseVerifyQueries("-- verify: select count(*) = 0 from pg_class where relname = 'delete_me'")).toHaveLength(
      1,
    );
  });

  it.each([
    ["a non-select statement", "-- verify: delete from usage_event"],
    ["a data-modifying CTE", "-- verify: with d as (delete from usage_event returning 1) select true"],
    ["two statements", "-- verify: select true; drop table college"],
    ["an update hidden after select", "-- verify: select true from (update job set title = 'x' returning 1) t"],
    // Found in security re-review: quoting tricks that hid a second statement from a naive check.
    [
      "a dollar-quoted string hiding a second statement",
      "-- verify: select $q$'$q$; commit; drop table college; select '1' = '1'",
    ],
    [
      "a block comment hiding a second statement",
      "-- verify: select 1 /* ' */ ; commit; drop table college; select '' = ''",
    ],
  ])("rejects %s", (_label, notes) => {
    expect(() => parseVerifyQueries(notes)).toThrow(/verify/i);
  });
});

// A certificate made for this test and used nowhere. Its key was thrown away when it was made.
const CERT = `-----BEGIN CERTIFICATE-----
MIIBnjCCAUOgAwIBAgIUKN7OOm0sHkH56MXsuSs944UB1scwCgYIKoZIzj0EAwIw
IzEhMB8GA1UEAwwYTWFkZS11cCB0ZXN0IGNlcnRpZmljYXRlMCAXDTI2MTIyNDA3
NTAxOVoYDzIxMjYxMTMwMDc1MDE5WjAjMSEwHwYDVQQDDBhNYWRlLXVwIHRlc3Qg
Y2VydGlmaWNhdGUwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAAT6jVifmE9PZAG2
DhexVW9pgNJpahMbQeK2TrIbvQucV66LakaB32aIo93kuHYfLd0Jxo31tUBel1K3
nU+B9//do1MwUTAdBgNVHQ4EFgQU7iZIMNnJRn2ZTlktWRNtiNzAQqkwHwYDVR0j
BBgwFoAU7iZIMNnJRn2ZTlktWRNtiNzAQqkwDwYDVR0TAQH/BAUwAwEB/zAKBggq
hkjOPQQDAgNJADBGAiEA32wu5oPK8M8E9qbkqQYyc65q/1F/rPxc3eukHSa3l8cC
IQDvCQWDNV75B5t/pA4/4RpkVO+F0ZWqyn0XzLTd9yjfQw==
-----END CERTIFICATE-----
`;

describe("a database URL that can't be read", () => {
  // The standard error repeats the whole value, and a host writes errors to its log.
  it.each([
    ["in quotes", '"postgresql://user:made-up-password@db.remote.example.test:5432/db"'],
    ["with # in the password", "postgresql://user:made-up#password@db.remote.example.test:5432/db"],
    ["with / in the password", "postgresql://user:made-up/password@db.remote.example.test:5432/db"],
    ["that is no URL at all", "made-up-password"],
    // These can be read, but wrongly: part of the password becomes the host name, which connection errors show.
    ["with @ and # in the password", "postgresql://user:p@made-up#password@db.remote.example.test:5432/db"],
    ["with @ and / in the password", "postgresql://user:p@made-up/password@db.remote.example.test:5432/db"],
    ["with @ and ? in the password", "postgresql://user:p@made-up?password@db.remote.example.test:5432/db"],
  ])("is refused without repeating any of it: one %s", (_what, url) => {
    for (const read of [isLocalUrl, sslFor]) {
      let error: unknown;
      try {
        read(url);
      } catch (err) {
        error = err;
      }
      expect(inspect(error)).toMatch(/database URL can't be read/);
      // Everything the log would show: the message, the stack and any extra properties.
      expect(inspect(error, { showHidden: true, depth: 5 })).not.toMatch(/made-up|remote\.example/);
    }
  });
});

describe("a database URL that can be read", () => {
  it.each([
    ["with only @ in the password, which is read correctly", "postgresql://user:p@ss@db.remote.example.test:5432/db"],
    ["with an encoded password", "postgresql://user:p%40%23%2F@db.remote.example.test:6543/db?pgbouncer=true"],
  ])("is accepted: one %s", (_what, url) => {
    expect(isLocalUrl(url)).toBe(false);
  });
});

describe("sslFor", () => {
  const REMOTE = "postgresql://u@db.remote.example.test:5432/db";

  // Whatever this computer has set must not reach these tests.
  beforeEach(() => {
    vi.stubEnv("DB_CA_CERT", "");
    vi.stubEnv("DB_CA_CERT_PATH", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("takes the certificate as text, for a host that has no files", () => {
    vi.stubEnv("DB_CA_CERT", CERT);
    expect(sslFor(REMOTE)).toEqual({ rejectUnauthorized: true, ca: CERT });
  });

  it("takes the certificate from a file", () => {
    const dir = mkdtempSync(join(tmpdir(), "ca-"));
    try {
      const path = join(dir, "ca.crt");
      writeFileSync(path, CERT);
      vi.stubEnv("DB_CA_CERT_PATH", path);
      expect(sslFor(REMOTE)).toEqual({ rejectUnauthorized: true, ca: CERT });
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("refuses both at once, so it is never unclear which one is used", () => {
    vi.stubEnv("DB_CA_CERT", CERT);
    vi.stubEnv("DB_CA_CERT_PATH", "certs/ca.crt");
    expect(() => sslFor(REMOTE)).toThrow(/not both/);
  });

  it.each([
    ["a file name", "certs/pasted-by-mistake.crt"],
    ["a certificate without its line breaks", CERT.replaceAll("\n", " ")],
    ["a certificate with its line breaks written out", CERT.replaceAll("\n", "\\n")],
    ["a certificate in quotes", `"${CERT}"`],
    ["a certificate that is cut off", CERT.slice(0, 200)],
  ])("refuses %s as the certificate's text, without repeating it", (_what, text) => {
    vi.stubEnv("DB_CA_CERT", text);
    expect(() => sslFor(REMOTE)).toThrow(/^DB_CA_CERT is not a certificate/);
    expect(() => sslFor(REMOTE)).not.toThrow(/pasted-by-mistake|BEGIN|MII/);
  });

  it("refuses a file that is not a certificate, even an empty one, and says it is the file", () => {
    const dir = mkdtempSync(join(tmpdir(), "ca-"));
    try {
      const empty = join(dir, "empty.crt");
      writeFileSync(empty, "");
      for (const path of ["package.json", empty]) {
        vi.stubEnv("DB_CA_CERT_PATH", path);
        expect(() => sslFor(REMOTE), path).toThrow(/^The file in DB_CA_CERT_PATH is not a certificate/);
      }
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("still checks certificates when none is given", () => {
    expect(sslFor(REMOTE)).toEqual({ rejectUnauthorized: true });
  });

  it("uses no TLS for local databases", () => {
    expect(sslFor("postgresql://u@127.0.0.1:5432/db")).toBe(false);
  });

  it("verifies certificates for remote databases", () => {
    expect(sslFor("postgresql://u@db.remote.example.test:5432/db?pgbouncer=true")).toMatchObject({
      rejectUnauthorized: true,
    });
  });

  it.each([
    "sslnegotiation=direct",
    "sslmode=no-verify",
    "sslmode=require",
    "uselibpqcompat=true&sslmode=require",
    "SSLROOTCERT=x",
    "ssl=0",
  ])("refuses a remote URL that overrides TLS with %s", (params) => {
    expect(() => sslFor(`postgresql://u@db.remote.example.test:5432/db?${params}`)).toThrow(/TLS settings/);
  });
});
