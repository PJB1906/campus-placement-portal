/**
 * Records a usage event from a server action, after its change has been saved. The write runs after
 * the response is sent (`after`), and `recordUsage` never throws, so it can't fail or slow the
 * visitor's action. If the visitor has no usage cookie, a fresh random value is used for this one event.
 */
import { cookies } from "next/headers";
import { after } from "next/server";
import type { Role } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/db";
import { createLogger } from "@/lib/logger";
import { USAGE_COOKIE, newSessionValue, recordUsage, type UsageEventName } from "@/lib/usage";

export async function recordActionEvent(eventName: UsageEventName, role: Role, route: string): Promise<void> {
  try {
    const sessionValue = (await cookies()).get(USAGE_COOKIE)?.value ?? newSessionValue();
    after(() => recordUsage(getPrisma(), { eventName, role, route, sessionValue }));
  } catch (err) {
    log.warn("usage event not recorded", { error: err instanceof Error ? err.name : "unknown" });
  }
}

const log = createLogger("usage");
