/**
 * Records a usage event from a server action, after its change has been saved. The write runs after
 * the response is sent (`after`), and `recordUsage` never throws, so it can't fail or slow the
 * visitor's action. If the visitor has no usage cookie, or one the proxy couldn't have set, a fresh
 * random value is used for this one event, so only a random value is ever hashed.
 */
import { cookies } from "next/headers";
import { after } from "next/server";
import type { Role } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/db";
import { createLogger } from "@/lib/logger";
import { USAGE_COOKIE, isSessionValue, newSessionValue, recordUsage, type UsageEventName } from "@/lib/usage";

const log = createLogger("usage");

export async function recordActionEvent(eventName: UsageEventName, role: Role, route: string): Promise<void> {
  try {
    const cookie = (await cookies()).get(USAGE_COOKIE)?.value;
    const sessionValue = isSessionValue(cookie) ? cookie : newSessionValue();
    after(() => recordUsage(getPrisma(), { eventName, role, route, sessionValue }));
  } catch (err) {
    log.warn("usage event not recorded", { error: err instanceof Error ? err.name : "unknown" });
  }
}
