/**
 * The officer's usage dashboard (PR 7.2, D22): the last 30 days of usage events, worked out from the
 * rows on each visit. Nothing is stored.
 *
 * Events belong to no demo world, so every number counts the whole site (the one exception to D16).
 * That is safe because a row holds only an event name, a role, a route pattern, a time and a one-way
 * hash of a random visit cookie, and this query never selects the hash. It reads the usage table alone
 * and never joins it to any other table.
 *
 * - Days are India's calendar days, as in the reports. India has no daylight saving, so a day always
 *   starts at the same fixed offset.
 * - One query returns the counts grouped by day, role and route. The days, the roles and the routes are
 *   all added up from those same rows, so they always agree with each other and with the total.
 * - The window is bound as two values, never put into the SQL text.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import type { Actor } from "@/lib/auth/action-core";
import { can } from "@/lib/auth/permissions";
import { dateInIndia } from "@/lib/validation";

export const USAGE_WINDOW_DAYS = 30;
export const TOP_ROUTES = 10;

/** The roles in the order they are shown; `null` is a visitor who hasn't chosen a role yet. */
const ROLE_ORDER: (Role | null)[] = ["STUDENT", "RECRUITER", "OFFICER", null];

export type UsageRow = { day: string; role: Role | null; route: string; events: number };
export type UsageReport = {
  total: number;
  /** Every day of the window, newest first, with 0 for a day with no events. */
  byDay: { day: string; events: number }[];
  /** Each role in a fixed order, then visitors with no role; 0 when a role has no events. */
  byRole: { role: Role | null; events: number }[];
  /** At most ten, most events first; equal counts in route order. */
  topRoutes: { route: string; events: number }[];
};

/** The window's India dates (YYYY-MM-DD), oldest first, ending today in India. */
export function lastDays(now: Date): string[] {
  const [y, m, d] = dateInIndia(now).split("-").map(Number) as [number, number, number];
  return Array.from({ length: USAGE_WINDOW_DAYS }, (_, i) =>
    new Date(Date.UTC(y, m - 1, d - (USAGE_WINDOW_DAYS - 1 - i))).toISOString().slice(0, 10),
  );
}

/** The moment a date begins in India: midnight at +05:30. */
export function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00+05:30`);
}

/** Adds up the rows. A row for a day outside `days` is ignored, so every number agrees with the total. */
export function buildUsageReport(rows: UsageRow[], days: string[]): UsageReport {
  const perDay = new Map(days.map((day) => [day, 0]));
  const perRole = new Map<Role | null, number>(ROLE_ORDER.map((role) => [role, 0]));
  const perRoute = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    if (!perDay.has(r.day)) continue;
    perDay.set(r.day, perDay.get(r.day)! + r.events);
    perRole.set(r.role, (perRole.get(r.role) ?? 0) + r.events);
    perRoute.set(r.route, (perRoute.get(r.route) ?? 0) + r.events);
    total += r.events;
  }
  return {
    total,
    byDay: [...days].reverse().map((day) => ({ day, events: perDay.get(day)! })),
    byRole: ROLE_ORDER.map((role) => ({ role, events: perRole.get(role)! })),
    topRoutes: [...perRoute.entries()]
      .sort(([ra, na], [rb, nb]) => nb - na || (ra < rb ? -1 : ra > rb ? 1 : 0))
      .slice(0, TOP_ROUTES)
      .map(([route, events]) => ({ route, events })),
  };
}

type DbRow = { day: string; role: Role | null; route: string; events: number };

/** The last 30 days of usage for the whole site, or null unless the role may view usage. */
export async function usageReport(db: PrismaClient, actor: Actor, now = new Date()): Promise<UsageReport | null> {
  if (!can(actor.role, "usage.view")) return null;
  const days = lastDays(now);
  const from = dayStart(days[0]!);
  // 30 whole days after the first midnight; India has no daylight saving, so a day is always 24 hours.
  const until = new Date(from.getTime() + USAGE_WINDOW_DAYS * 86_400_000);
  // The bounds keep the query small. The day list is a second guard: rows for any other day are
  // dropped when the rows are added up, so either one alone gives the same page.
  const rows = await db.$queryRaw<DbRow[]>`
    SELECT to_char("at" AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
           "role"::text AS role,
           "route" AS route,
           count(*)::int AS events
    FROM "usage_event"
    WHERE "at" >= ${from} AND "at" < ${until}
    GROUP BY 1, 2, 3`;
  return buildUsageReport(rows, days);
}
