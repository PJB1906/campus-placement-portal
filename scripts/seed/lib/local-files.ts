/** Local-file helpers shared by the seed scripts. */
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import type { FileHashes } from "./store-verified";
import type { Source } from "./sources";

/**
 * Data paths are relative to the repository root, where data/raw/ is git-ignored. Running from
 * anywhere else could put a 500 MB file in a folder git would pick up, so refuse.
 */
export function assertRepoRoot(): void {
  let name: unknown;
  try {
    name = (JSON.parse(readFileSync("package.json", "utf8")) as { name?: unknown }).name;
  } catch {
    name = undefined;
  }
  if (name !== "campus-placement-portal") {
    throw new Error("run this from the repository root (use the npm script)");
  }
}

export async function hashFile(path: string): Promise<FileHashes> {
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

/** True when the hashes match the approved checksum and size for this source. */
export function matchesApproved(src: Source, h: FileHashes): boolean {
  const checksumOk = h.sha256 === src.sha256 && (src.kind !== "openml" || h.md5 === src.md5);
  return checksumOk && h.bytes === src.bytes;
}

/** Hashes for a file that is already present and verified, or null. */
export async function verifiedPresent(src: Source): Promise<FileHashes | null> {
  if (!existsSync(src.path)) return null;
  const h = await hashFile(src.path);
  return matchesApproved(src, h) ? h : null;
}
