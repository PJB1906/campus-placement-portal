/**
 * Page views (Phase 7, D22). Each page reports its own path once it is shown (src/app/usage-beacon.tsx).
 * Only a same-site report with a usage cookie the proxy set is recorded, as the path's page pattern,
 * the cookie's hash and the active role (only if the signed-in visitor really holds it). A body over
 * 1 KB is refused unread. The answer is always 204 with no body, and
 * the write runs after it is sent, so a page never waits for it or sees a failure.
 */
import { cookies } from "next/headers";
import { after, NextResponse, type NextRequest } from "next/server";
import { ACTIVE_ROLE_COOKIE, parseActiveRole } from "@/lib/auth/actor-cookie";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { loadActor } from "@/lib/demo/world";
import { PageViewBody, USAGE_COOKIE, isSessionValue, recordUsage, routePattern, sameOrigin } from "@/lib/usage";

export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
  if (!sameOrigin(request)) return done;
  const jar = await cookies();
  const sessionValue = jar.get(USAGE_COOKIE)?.value;
  if (!isSessionValue(sessionValue)) return done;
  if (Number(request.headers.get("content-length") ?? "0") > 1024) return done;
  const text = await request.text().catch(() => "");
  if (text.length > 1024) return done;
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    return done;
  }
  const body = PageViewBody.safeParse(raw);
  if (!body.success) return done;

  // The active-role cookie is set by the browser, so the role counts only if the visitor holds it.
  const viewer = await getViewer();
  const claimed = parseActiveRole(jar.get(ACTIVE_ROLE_COOKIE)?.value);
  const role =
    viewer && claimed && (await loadActor(getPrisma(), viewer.authUserId, claimed)) !== null ? claimed : null;
  const event = { eventName: "page_view" as const, role, route: routePattern(body.data.path), sessionValue };
  after(() => recordUsage(getPrisma(), event));
  return done;
}
