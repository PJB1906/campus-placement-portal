/**
 * Next.js 16 proxy (formerly middleware): refreshes the Supabase session cookie on every request
 * so server code sees a valid session. Its one access rule is a fast redirect for signed-out
 * visitors on pages that need a session; pages and actions still check the viewer (and, from
 * PR 2.2, the role) on the server themselves.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { needsSignIn } from "@/lib/auth/routes";
import { SESSION_COOKIE_OPTIONS, supabaseConfig } from "@/lib/supabase/config";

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

  if (!data && needsSignIn(request.nextUrl.pathname)) {
    const redirect = NextResponse.redirect(new URL("/", request.url));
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
