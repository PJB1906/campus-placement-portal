/**
 * Streams a download into `<dest>.partial`, hashing as it goes, and only renames it to `dest`
 * once the size and checksum are accepted. Stops as soon as the size limit is passed. On any
 * failure the partial file is deleted. (download.ts removes an unverified file at `dest` before
 * downloading, so a failed retry cannot leave it in place either.)
 */
import { createHash } from "node:crypto";
import { mkdirSync, renameSync, rmSync } from "node:fs";
import { open } from "node:fs/promises";
import { dirname } from "node:path";

export type FileHashes = { md5: string; sha256: string; bytes: number };

export async function storeVerified(
  body: AsyncIterable<Uint8Array>,
  dest: string,
  options: { maxBytes: number; exactBytes?: boolean; accept: (h: FileHashes) => boolean },
): Promise<FileHashes> {
  mkdirSync(dirname(dest), { recursive: true });
  const partial = `${dest}.partial`;
  const md5 = createHash("md5");
  const sha256 = createHash("sha256");
  let bytes = 0;
  const file = await open(partial, "w");
  try {
    for await (const chunk of body) {
      bytes += chunk.length;
      if (bytes > options.maxBytes) throw new Error(`download is more than ${options.maxBytes} bytes`);
      md5.update(chunk);
      sha256.update(chunk);
      await file.write(chunk);
    }
    await file.close();
    const hashes = { md5: md5.digest("hex"), sha256: sha256.digest("hex"), bytes };
    if (options.exactBytes && bytes !== options.maxBytes) {
      throw new Error(`download is ${bytes} bytes, expected ${options.maxBytes}`);
    }
    if (!options.accept(hashes)) throw new Error("checksum does not match the approved value; file discarded");
    renameSync(partial, dest);
    return hashes;
  } catch (err) {
    await file.close().catch(() => {});
    rmSync(partial, { force: true });
    throw err;
  }
}
