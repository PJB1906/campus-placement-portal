/**
 * Usage events (Phase 7): a small, fixed set of events with no personal data in them.
 * - The event name is one of four.
 * - The route is a page pattern such as `/recruiter/jobs/[id]`, never the real URL, so no id or typed
 *   text is stored. Anything not on the list is stored as "other".
 * - The session is a random value in its own cookie, never taken from the login. Only its SHA-256
 *   hash is stored, and the cookie lasts one day.
 * Page views are reported by each page once it is shown (src/app/usage-beacon.tsx), because Next
 * can show a page with no request of its own (after a form action, or from a prefetch).
 * Recording never throws: a failure is logged without any values and the visitor's request goes on.
 * No Next.js imports here, so the proxy, actions and tests can all use it.
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { createLogger } from "@/lib/logger";

export const USAGE_EVENTS = ["page_view", "apply", "drive_approved", "offer_accepted"] as const;
export const UsageEventName = z.enum(USAGE_EVENTS);
export type UsageEventName = z.infer<typeof UsageEventName>;

export const USAGE_COOKIE = "cpp_usage";
export const USAGE_COOKIE_MAX_AGE = 24 * 60 * 60;

/** Every page in src/app. A dynamic segment stands for any one path segment. */
const PAGES = [
  "/",
  "/account",
  "/benchmarks",
  "/login",
  "/login/officer",
  "/login/recruiter",
  "/login/student",
  "/officer",
  "/officer/applications",
  "/officer/drives",
  "/officer/reconciliation",
  "/officer/reports",
  "/officer/settings",
  "/officer/usage",
  "/recruiter",
  "/recruiter/jobs/new",
  "/recruiter/jobs/[id]",
  "/recruiter/settings",
  "/student",
  "/student/applications",
  "/student/drives",
  "/student/settings",
];

/** The page pattern for a path, or "other". */
export function routePattern(pathname: string): string {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  const parts = path.split("/");
  for (const page of PAGES) {
    const want = page.split("/");
    if (want.length !== parts.length) continue;
    if (want.every((seg, i) => (seg.startsWith("[") ? parts[i] !== "" : seg === parts[i]))) return page;
  }
  return "other";
}

/** What a page sends when it is shown: its own path, which becomes a pattern before it is stored. */
export const PageViewBody = z.object({ path: z.string().startsWith("/").max(300) });

/** A page-view report must come from this site's own pages (the browser sets Origin on a POST). */
export function sameOrigin(req: { headers: Headers; nextUrl: URL }): boolean {
  return req.headers.get("origin") === req.nextUrl.origin;
}

/** A value the proxy could have set: anything else is replaced, and a report without one is ignored. */
export function isSessionValue(value: string | undefined): value is string {
  return value !== undefined && /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** A fresh random session value: 32 bytes, base64url. */
export function newSessionValue(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSession(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const log = createLogger("usage");

export async function recordUsage(
  prisma: PrismaClient,
  event: { eventName: UsageEventName; role: Role | null; route: string; sessionValue: string },
): Promise<void> {
  try {
    const eventName = UsageEventName.parse(event.eventName);
    await prisma.usageEvent.create({
      data: { eventName, role: event.role, route: event.route, sessionHash: hashSession(event.sessionValue) },
    });
  } catch (err) {
    // The error's kind only: its message could repeat the values.
    log.warn("usage event not recorded", { error: err instanceof Error ? err.name : "unknown" });
  }
}
