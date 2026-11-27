/**
 * Page views (Phase 7, D22). Each page reports its own path once it is shown (src/app/usage-beacon.tsx).
 * Only a same-site report with a usage cookie the proxy set is recorded, as the path's page pattern,
 * the cookie's hash and the active role (if signed in). The answer is always 204 with no body, and
 * the write runs after it is sent, so a page never waits for it or sees a failure.
 */
import { cookies } from "next/headers";
import { after, NextResponse, type NextRequest } from "next/server";
import { ACTIVE_ROLE_COOKIE, parseActiveRole } from "@/lib/auth/actor-cookie";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { PageViewBody, USAGE_COOKIE, isSessionValue, recordUsage, routePattern, sameOrigin } from "@/lib/usage";

export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
  if (!sameOrigin(request)) return done;
  const jar = await cookies();
  const sessionValue = jar.get(USAGE_COOKIE)?.value;
  if (!isSessionValue(sessionValue)) return done;
  const body = PageViewBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return done;

  const role = (await getViewer()) ? parseActiveRole(jar.get(ACTIVE_ROLE_COOKIE)?.value) : null;
  const event = { eventName: "page_view" as const, role, route: routePattern(body.data.path), sessionValue };
  after(() => recordUsage(getPrisma(), event));
  return done;
}
