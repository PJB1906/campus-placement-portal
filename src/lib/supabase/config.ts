/** Supabase project URL and publishable key (public by design; access is limited by RLS, D13). */
export function supabaseConfig(): { url: string; publishableKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be set");
  }
  return { url, publishableKey };
}

/**
 * Options for the session cookies. Only server code talks to Supabase (there is no browser client),
 * so the cookies are httpOnly: page scripts cannot read the session token. Browsers treat
 * http://localhost as secure, so `secure` also works for the e2e server.
 */
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;
