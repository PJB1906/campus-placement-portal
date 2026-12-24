/**
 * The daily call that deletes old demos (vercel.json sets the time). Anyone can reach this address, so it does
 * nothing without the secret, which the host sends by itself when CRON_SECRET is set. Answers and logs hold counts only.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { getPrisma } from "@/lib/db";
import { deleteOldDemos } from "@/lib/demo/cleanup";
import { createLogger } from "@/lib/logger";

const log = createLogger("cleanup");
const MIN_SECRET_LENGTH = 16;

/** Seconds the host lets this run: enough for all three tries, and the most the free plan allows. */
export const maxDuration = 300;

/** Without a proper secret on the server, every call is refused. */
function isAllowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH) return false;
  // Hashes have equal lengths, which this comparison needs, and it takes the same time wherever they differ.
  const hash = (text: string) => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`));
}

const answer = (status: number, body?: object) =>
  new Response(body ? JSON.stringify(body) : null, {
    status,
    headers: { "cache-control": "no-store", ...(body ? { "content-type": "application/json" } : {}) },
  });

export async function GET(request: Request): Promise<Response> {
  if (!isAllowed(request)) return answer(401);
  try {
    const deleted = await deleteOldDemos(getPrisma());
    log.info("old demos deleted", deleted);
    return answer(200, deleted);
  } catch (err) {
    // The error's kind only: its message could repeat ids or the database's address.
    log.error("cleanup failed, nothing was deleted", { error: err instanceof Error ? err.name : "unknown" });
    return answer(500);
  }
}
