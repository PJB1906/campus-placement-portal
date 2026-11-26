// Download helpers: redirect checking on every hop, verified storage, and a CSV review case.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseCsv } from "../../scripts/seed/lib/csv";
import { fetchApproved } from "../../scripts/seed/lib/fetch-approved";
import { storeVerified } from "../../scripts/seed/lib/store-verified";

const HOSTS = ["data.example.test", "files.example.test"];

/** A fake fetch that answers from a map of URL -> [status, location?]. Records every URL asked for. */
function fakeFetch(routes: Record<string, [number, string?]>) {
  const asked: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    const route = routes[url];
    if (!route) return new Response("not found", { status: 404 });
    const [status, location] = route;
    return new Response(status >= 300 && status < 400 ? null : "ok", {
      status,
      headers: location ? { location } : {},
    });
  }) as typeof fetch;
  return { impl, asked };
}

describe("fetchApproved", () => {
  it("follows redirects between approved https hosts and returns the final response", async () => {
    const { impl, asked } = fakeFetch({
      "https://data.example.test/a": [302, "https://files.example.test/b"],
      "https://files.example.test/b": [302, "/c"],
      "https://files.example.test/c": [200],
    });
    const res = await fetchApproved("https://data.example.test/a", HOSTS, { fetchImpl: impl });
    expect(res.status).toBe(200);
    expect(asked).toEqual([
      "https://data.example.test/a",
      "https://files.example.test/b",
      "https://files.example.test/c",
    ]);
  });

  it.each([
    ["an http hop", "http://files.example.test/b"],
    ["a foreign host", "https://mirror.other.test/b"],
    ["a look-alike host", "https://files.example.test.evil.test/b"],
  ])("refuses %s before requesting it", async (_label, location) => {
    const { impl, asked } = fakeFetch({ "https://data.example.test/a": [302, location] });
    await expect(fetchApproved("https://data.example.test/a", HOSTS, { fetchImpl: impl })).rejects.toThrow(/approved/);
    expect(asked).toEqual(["https://data.example.test/a"]);
  });

  it("refuses a starting URL that is not approved", async () => {
    const { impl, asked } = fakeFetch({});
    await expect(fetchApproved("https://other.test/x", HOSTS, { fetchImpl: impl })).rejects.toThrow(/approved/);
    expect(asked).toEqual([]);
  });

  it("gives up after too many redirects", async () => {
    const { impl } = fakeFetch({
      "https://data.example.test/a": [302, "https://data.example.test/b"],
      "https://data.example.test/b": [302, "https://data.example.test/a"],
    });
    await expect(fetchApproved("https://data.example.test/a", HOSTS, { fetchImpl: impl, maxHops: 3 })).rejects.toThrow(
      /redirects/,
    );
  });
});

async function* chunks(...parts: string[]): AsyncGenerator<Uint8Array> {
  for (const p of parts) yield new TextEncoder().encode(p);
}

async function* failing(): AsyncGenerator<Uint8Array> {
  yield new TextEncoder().encode("partial");
  throw new Error("network dropped");
}

describe("storeVerified", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "store-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps the file when the size and checksum are accepted", async () => {
    const dest = join(dir, "f.txt");
    const h = await storeVerified(chunks("hello ", "world"), dest, { maxBytes: 11, accept: () => true });
    expect(h.bytes).toBe(11);
    expect(h.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(readFileSync(dest, "utf8")).toBe("hello world");
    expect(existsSync(`${dest}.partial`)).toBe(false);
  });

  it("stops and deletes the partial file as soon as the size limit is passed", async () => {
    const dest = join(dir, "f.txt");
    await expect(storeVerified(chunks("12345", "67890"), dest, { maxBytes: 6, accept: () => true })).rejects.toThrow(
      /more than 6 bytes/,
    );
    expect(existsSync(dest)).toBe(false);
    expect(existsSync(`${dest}.partial`)).toBe(false);
  });

  it("deletes the partial file when the checksum is rejected", async () => {
    const dest = join(dir, "f.txt");
    await expect(storeVerified(chunks("abc"), dest, { maxBytes: 3, accept: () => false })).rejects.toThrow(/checksum/);
    expect(existsSync(dest)).toBe(false);
    expect(existsSync(`${dest}.partial`)).toBe(false);
  });

  it("deletes the partial file when the stream fails", async () => {
    const dest = join(dir, "f.txt");
    await expect(storeVerified(failing(), dest, { maxBytes: 100, accept: () => true })).rejects.toThrow(/network/);
    expect(existsSync(`${dest}.partial`)).toBe(false);
  });

  it("rejects a file shorter than expected", async () => {
    const dest = join(dir, "f.txt");
    await expect(
      storeVerified(chunks("ab"), dest, { maxBytes: 5, exactBytes: true, accept: () => true }),
    ).rejects.toThrow(/2 bytes, expected 5/);
    expect(existsSync(dest)).toBe(false);
  });
});

describe("parseCsv: review cases", () => {
  it("treats a quote inside an unquoted field as an ordinary character", () => {
    expect(parseCsv('x"y,z\n1,2\n')).toEqual([
      ['x"y', "z"],
      ["1", "2"],
    ]);
  });
});
