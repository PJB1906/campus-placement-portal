/**
 * Next.js 16 proxy (formerly middleware): refreshes the Supabase session cookie on every request
 * so server code sees a valid session, and redirects visitors away from pages they can't use
 * (signed out, or acting in another role) with a real 307. Pages and actions still load the
 * profile from the database and check again; this is only the fast first gate.
 * It also gives each browser its own random usage cookie (Phase 7, src/lib/usage.ts).
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ACTIVE_ROLE_COOKIE, parseActiveRole } from "@/lib/auth/actor-cookie";
import { accessFor, redirectFor } from "@/lib/auth/routes";
import { SESSION_COOKIE_OPTIONS, supabaseConfig } from "@/lib/supabase/config";
import { USAGE_COOKIE, USAGE_COOKIE_MAX_AGE, isSessionValue, newSessionValue } from "@/lib/usage";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, publishableKey } = supabaseConfig();
  const supabase = createServerClient(url, publishableKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });
  // Verifies the token and refreshes it if it has expired.
  const { data } = await supabase.auth.getClaims();

  const signedIn = Boolean(data);
  const activeRole = parseActiveRole(request.cookies.get(ACTIVE_ROLE_COOKIE)?.value);

  // The usage cookie is random and separate from the login. A new one starts after a day.
  if (!isSessionValue(request.cookies.get(USAGE_COOKIE)?.value)) {
    response.cookies.set(USAGE_COOKIE, newSessionValue(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production" && request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: USAGE_COOKIE_MAX_AGE,
    });
  }

  const target = redirectFor(accessFor(request.nextUrl.pathname), { signedIn, activeRole });
  if (target) {
    const redirect = NextResponse.redirect(new URL(target, request.url));
    // Keep any cookie changes (e.g. a cleared, expired session).
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

export const config = {
  // Everything except static assets and images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
