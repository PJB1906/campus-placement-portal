/**
 * Downloads the approved raw datasets into data/raw/ (git-ignored). Sources: scripts/seed/lib/sources.ts.
 *
 *   npm run seed:download            # dry run: re-checks each source's API, prints URL, size, licence
 *   npm run seed:download -- --yes   # downloads, verifies checksums, rows and columns, writes the manifest
 *
 * Stops with a clear message on any change of licence, checksum, host, size, row count or columns,
 * or if the Mendeley copy differs from the OpenML data. Nothing personal is logged.
 */
import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { parseArff } from "../../src/lib/arff";
import { compareCohorts } from "./lib/cross-check";
import { parseCsv } from "./lib/csv";
import { checkRawFile } from "./lib/raw-checks";
import {
  checkMendeleyMetadata,
  checkOpenMlDescription,
  MENDELEY_DOWNLOAD_HOSTS,
  OPENML_HOSTS,
  SOURCES,
  type Source,
} from "./lib/sources";

// A generic client name; no personal or project details go to outside services.
const HEADERS = { "user-agent": "dataset-downloader/1.0", accept: "application/json" };

type Resolved = {
  src: Source;
  fileUrl: string;
  apiUrl: string;
  landingPage: string;
  size: number | null;
  hosts: string[];
};

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${url} returned HTTP ${res.status}`);
  return res.json();
}

function assertHost(url: string, hosts: string[], what: string): void {
  const u = new URL(url);
  if (u.protocol !== "https:" || !hosts.includes(u.hostname)) {
    throw new Error(`${what}: redirected to ${u.host}, which is not an approved host`);
  }
}

async function contentLength(url: string, hosts: string[], what: string): Promise<number | null> {
  const res = await fetch(url, { method: "HEAD", headers: HEADERS, redirect: "follow" });
  assertHost(res.url, hosts, what);
  if (!res.ok) throw new Error(`${what}: HEAD returned HTTP ${res.status}`);
  const len = res.headers.get("content-length");
  return len ? Number(len) : null;
}

async function resolve(src: Source): Promise<Resolved> {
  if (src.kind === "openml") {
    const apiUrl = `https://www.openml.org/api/v1/json/data/${src.datasetId}`;
    const { url } = checkOpenMlDescription(await getJson(apiUrl), src);
    const size = await contentLength(url, OPENML_HOSTS, src.id);
    const landingPage = `https://www.openml.org/d/${src.datasetId}`;
    return { src, fileUrl: url, apiUrl, landingPage, size, hosts: OPENML_HOSTS };
  }
  const apiUrl = `https://data.mendeley.com/public-api/datasets/${src.datasetId}?version=${src.version}`;
  const filesUrl = `https://data.mendeley.com/public-api/datasets/${src.datasetId}/files?folder_id=root&version=${src.version}`;
  const { url, size } = checkMendeleyMetadata(await getJson(apiUrl), await getJson(filesUrl), src);
  const landingPage = `https://data.mendeley.com/datasets/${src.datasetId}/${src.version}`;
  return { src, fileUrl: url, apiUrl, landingPage, size, hosts: MENDELEY_DOWNLOAD_HOSTS };
}

async function hashes(path: string): Promise<{ md5: string; sha256: string; bytes: number }> {
  const md5 = createHash("md5");
  const sha256 = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    md5.update(chunk as Buffer);
    sha256.update(chunk as Buffer);
    bytes += (chunk as Buffer).length;
  }
  return { md5: md5.digest("hex"), sha256: sha256.digest("hex"), bytes };
}

function expectedHashOk(src: Source, h: { md5: string; sha256: string }): boolean {
  return src.kind === "openml" ? h.md5 === src.md5 : h.sha256 === src.sha256;
}

async function download(r: Resolved): Promise<void> {
  const { src } = r;
  mkdirSync(dirname(src.path), { recursive: true });
  const partial = `${src.path}.partial`;
  const res = await fetch(r.fileUrl, { headers: { "user-agent": HEADERS["user-agent"] }, redirect: "follow" });
  assertHost(res.url, r.hosts, src.id);
  if (!res.ok || !res.body) throw new Error(`${src.id}: download returned HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream), createWriteStream(partial));
  const h = await hashes(partial);
  if (r.size !== null && h.bytes !== r.size) {
    rmSync(partial, { force: true });
    throw new Error(`${src.id}: downloaded ${h.bytes} bytes, expected ${r.size}`);
  }
  if (!expectedHashOk(src, h)) {
    rmSync(partial, { force: true });
    throw new Error(`${src.id}: checksum does not match the approved value; file discarded`);
  }
  renameSync(partial, src.path);
}

async function main() {
  const apply = process.argv.includes("--yes");
  console.log("== Sources (checked against their official APIs)");
  const resolved: Resolved[] = [];
  for (const src of SOURCES) {
    const r = await resolve(src);
    const present = existsSync(src.path) && expectedHashOk(src, await hashes(src.path));
    resolved.push(r);
    const mb = r.size === null ? "unknown size" : `${r.size.toLocaleString("en-US")} bytes`;
    console.log(
      `  ${src.id}: ${mb}, licence "${src.licence}", ${present ? "already present and verified" : "to download"}`,
    );
    console.log(`    from ${r.fileUrl}`);
    console.log(`    to   ${src.path}`);
  }
  if (!apply) {
    console.log("\nDry run only. Re-run with --yes to download.");
    return;
  }

  console.log("\n== Download");
  for (const r of resolved) {
    if (existsSync(r.src.path) && expectedHashOk(r.src, await hashes(r.src.path))) {
      console.log(`  ${r.src.id}: already present, checksum ok`);
      continue;
    }
    await download(r);
    console.log(`  ${r.src.id}: downloaded, checksum ok`);
  }

  console.log("\n== Rows and columns");
  let failed = false;
  for (const src of SOURCES) {
    const result = await checkRawFile({ ...src, format: src.kind === "openml" ? "arff" : "csv" });
    console.log(`  ${src.id}: ${result.ok ? "ok" : "FAILED"} (${result.rows ?? "?"} rows)`);
    for (const p of result.problems) console.log(`    ${p}`);
    failed ||= !result.ok;
  }
  if (failed) throw new Error("raw file checks failed; stop and ask before continuing");

  console.log("\n== Mendeley copy vs OpenML 43307");
  const cohort = SOURCES.find((s) => s.id === "openml-43307");
  const copy = SOURCES.find((s) => s.id === "mendeley-795k59sg3z");
  if (!cohort || !copy) throw new Error("source list changed");
  const arff = parseArff(readFileSync(cohort.path, "utf8"));
  const cross = compareCohorts(cohort.columns, arff.rows, parseCsv(readFileSync(copy.path, "utf8")));
  console.log(`  compared ${cross.compared} rows, ${cross.differences.length} differences`);
  for (const d of cross.differences.slice(0, 20)) console.log(`    ${d}`);
  if (cross.differences.length > 0) throw new Error("the Mendeley copy differs from OpenML; stop and ask");

  const accessedAt = new Date().toISOString();
  const manifest = [];
  for (const r of resolved) {
    const h = await hashes(r.src.path);
    const check = await checkRawFile({ ...r.src, format: r.src.kind === "openml" ? "arff" : "csv" });
    manifest.push({
      id: r.src.id,
      landing_page: r.landingPage,
      metadata_api: r.apiUrl,
      file_url: r.fileUrl,
      licence: r.src.licence,
      accessed_at: accessedAt,
      bytes: h.bytes,
      rows: check.rows,
      columns: r.src.columns.length,
      md5: h.md5,
      sha256: h.sha256,
    });
  }
  writeFileSync("data/raw/manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
  console.log("\nWrote data/raw/manifest.json");
  console.log(
    "Licences: OpenML 43307 CC0; OpenML 45952 CC BY-SA (credit and share-alike apply); Mendeley CC BY 4.0 (cross-check only).",
  );
}

main().catch((err: unknown) => {
  console.error(`seed:download FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
});
