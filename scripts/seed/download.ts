/**
 * Downloads the approved raw datasets into data/raw/ (git-ignored). Sources: scripts/seed/lib/sources.ts.
 *
 *   npm run seed:download            # dry run: re-checks each source's API, prints URL, size, licence
 *   npm run seed:download -- --yes   # downloads, verifies checksums, rows and columns, writes the manifest
 *
 * Every request and redirect hop must be https on an approved host. Each file is cut off at its
 * approved size and kept only if its checksum matches. Stops with a clear message on any change of
 * licence, checksum, host, size, row count or columns, or if the Mendeley copy differs from the
 * OpenML data. Nothing personal is logged.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { parseArff } from "../../src/lib/arff";
import { compareCohorts } from "./lib/cross-check";
import { parseCsv } from "./lib/csv";
import { fetchApproved } from "./lib/fetch-approved";
import { assertRepoRoot, hashFile, matchesApproved, verifiedPresent } from "./lib/local-files";
import { checkRawFile } from "./lib/raw-checks";
import {
  checkMendeleyMetadata,
  checkOpenMlDescription,
  MENDELEY_DOWNLOAD_HOSTS,
  MENDELEY_HOSTS,
  NIRF_FILES,
  nirfHost,
  OPENML_HOSTS,
  SOURCES,
  type Source,
} from "./lib/sources";
import { storeVerified, type FileHashes } from "./lib/store-verified";

// A generic client name; no personal or project details go to outside services.
const USER_AGENT = "dataset-downloader/1.0";
const API_TIMEOUT_MS = 60_000;
const FILE_TIMEOUT_MS = 30 * 60_000;
const MANIFEST = "data/raw/manifest.json";
const MAX_JSON_BYTES = 2_000_000;

type Resolved = { src: Source; fileUrl: string; apiUrl: string; landingPage: string; hosts: string[] };
type ManifestEntry = { id: string; accessed_at: string } & Record<string, unknown>;

async function getJson(url: string, hosts: string[]): Promise<unknown> {
  const res = await fetchApproved(url, hosts, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    timeoutMs: API_TIMEOUT_MS,
  });
  if (!res.ok) throw new Error(`${new URL(url).host} API returned HTTP ${res.status}`);
  // Read the response with a size cap instead of res.json(), which would accept any size.
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of Readable.fromWeb(res.body as import("node:stream/web").ReadableStream<Uint8Array>)) {
    size += (chunk as Buffer).length;
    if (size > MAX_JSON_BYTES) throw new Error(`${new URL(url).host} API response is larger than expected`);
    parts.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8")) as unknown;
}

async function resolve(src: Source): Promise<Resolved> {
  if (src.kind === "openml") {
    const apiUrl = `https://www.openml.org/api/v1/json/data/${src.datasetId}`;
    const { url } = checkOpenMlDescription(await getJson(apiUrl, OPENML_HOSTS), src);
    const head = await fetchApproved(url, OPENML_HOSTS, {
      method: "HEAD",
      headers: { "user-agent": USER_AGENT },
      timeoutMs: API_TIMEOUT_MS,
    });
    const size = Number(head.headers.get("content-length"));
    if (!head.ok || size !== src.bytes) {
      throw new Error(`${src.id}: server reports ${size || "no"} bytes, approved ${src.bytes}; stop and ask`);
    }
    const landingPage = `https://www.openml.org/d/${src.datasetId}`;
    return { src, fileUrl: url, apiUrl, landingPage, hosts: OPENML_HOSTS };
  }
  const apiUrl = `https://data.mendeley.com/public-api/datasets/${src.datasetId}?version=${src.version}`;
  const filesUrl = `https://data.mendeley.com/public-api/datasets/${src.datasetId}/files?folder_id=root&version=${src.version}`;
  const meta = checkMendeleyMetadata(
    await getJson(apiUrl, MENDELEY_HOSTS),
    await getJson(filesUrl, MENDELEY_HOSTS),
    src,
  );
  if (meta.size !== src.bytes) throw new Error(`${src.id}: API reports ${meta.size} bytes, approved ${src.bytes}`);
  const landingPage = `https://data.mendeley.com/datasets/${src.datasetId}/${src.version}`;
  return { src, fileUrl: meta.url, apiUrl, landingPage, hosts: MENDELEY_DOWNLOAD_HOSTS };
}

async function download(r: Resolved): Promise<FileHashes> {
  const res = await fetchApproved(r.fileUrl, r.hosts, {
    headers: { "user-agent": USER_AGENT },
    timeoutMs: FILE_TIMEOUT_MS,
  });
  if (!res.ok || !res.body) throw new Error(`${r.src.id}: download returned HTTP ${res.status}`);
  const body = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream<Uint8Array>);
  return storeVerified(body, r.src.path, {
    maxBytes: r.src.bytes,
    exactBytes: true,
    accept: (h) => matchesApproved(r.src, h),
  });
}

function previousManifest(): Map<string, ManifestEntry> {
  if (!existsSync(MANIFEST)) return new Map();
  try {
    const entries = JSON.parse(readFileSync(MANIFEST, "utf8")) as ManifestEntry[];
    return new Map(entries.map((e) => [e.id, e]));
  } catch {
    return new Map();
  }
}

async function main() {
  assertRepoRoot();
  const apply = process.argv.includes("--yes");
  console.log("== Sources (checked against their official APIs)");
  const resolved: Resolved[] = [];
  for (const src of SOURCES) {
    const r = await resolve(src);
    const present = (await verifiedPresent(src)) !== null;
    resolved.push(r);
    const state = present ? "already present and verified" : "to download";
    console.log(`  ${src.id}: ${src.bytes.toLocaleString("en-US")} bytes, licence "${src.licence}", ${state}`);
    console.log(`    from ${r.fileUrl}`);
    console.log(`    to   ${src.path}`);
  }
  console.log("\n== NIRF files (pinned checksums)");
  const nirfPresent = new Map<string, boolean>();
  for (const f of NIRF_FILES) {
    const present = existsSync(f.path) && (await hashFile(f.path)).sha256 === f.sha256;
    nirfPresent.set(f.id, present);
    console.log(
      `  ${f.id}: ${f.bytes.toLocaleString("en-US")} bytes, ${present ? "already present and verified" : "to download"}`,
    );
    console.log(`    from ${f.url}`);
  }
  if (!apply) {
    console.log("\nDry run only. Re-run with --yes to download.");
    return;
  }

  console.log("\n== Download");
  const hashes = new Map<string, FileHashes>();
  const downloadedNow = new Set<string>();
  for (const r of resolved) {
    const existing = await verifiedPresent(r.src);
    if (existing) {
      hashes.set(r.src.id, existing);
      console.log(`  ${r.src.id}: already present, checksum ok`);
      continue;
    }
    // A file that is present but fails verification is removed first, so it can never be used.
    rmSync(r.src.path, { force: true });
    hashes.set(r.src.id, await download(r));
    downloadedNow.add(r.src.id);
    console.log(`  ${r.src.id}: downloaded, checksum ok`);
  }

  for (const f of NIRF_FILES) {
    if (nirfPresent.get(f.id)) continue;
    rmSync(f.path, { force: true });
    const res = await fetchApproved(f.url, nirfHost(f), {
      headers: { "user-agent": USER_AGENT },
      timeoutMs: FILE_TIMEOUT_MS,
    });
    if (!res.ok || !res.body) throw new Error(`${f.id}: download returned HTTP ${res.status}`);
    await storeVerified(Readable.fromWeb(res.body as import("node:stream/web").ReadableStream<Uint8Array>), f.path, {
      maxBytes: f.bytes,
      exactBytes: true,
      accept: (h) => h.sha256 === f.sha256,
    });
    console.log(`  ${f.id}: downloaded, checksum ok`);
  }

  console.log("\n== Rows and columns");
  const rows = new Map<string, number | null>();
  let failed = false;
  for (const src of SOURCES) {
    const result = await checkRawFile(src);
    rows.set(src.id, result.rows);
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

  // accessed_at is when each file was actually downloaded; files kept from an earlier run keep their date.
  const previous = previousManifest();
  const now = new Date().toISOString();
  const manifest = resolved.map((r) => {
    const h = hashes.get(r.src.id);
    return {
      id: r.src.id,
      landing_page: r.landingPage,
      metadata_api: r.apiUrl,
      file_url: r.fileUrl,
      licence: r.src.licence,
      accessed_at: downloadedNow.has(r.src.id) ? now : (previous.get(r.src.id)?.accessed_at ?? now),
      bytes: h?.bytes,
      rows: rows.get(r.src.id),
      columns: r.src.columns.length,
      md5: h?.md5,
      sha256: h?.sha256,
    };
  });
  writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`\nWrote ${MANIFEST}`);
  console.log(
    "Licences: OpenML 43307 CC0; OpenML 45952 CC BY-SA (credit and share-alike apply); " +
      "Mendeley CC BY 4.0 (cross-check only).",
  );
}

main().catch((err: unknown) => {
  console.error(`seed:download FAILED: ${(err as Error).message}`);
  process.exitCode = 1;
});
