/**
 * "Who is viewing": the signed-in Supabase user, read from verified JWT claims on the server.
 * Only the user id and the anonymous flag are kept; no email, phone or other claim is copied.
 * Roles are not here: they come from our own Profile table (PR 2.2), never from the browser.
 */
import { connection } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type Viewer = { authUserId: string; isAnonymous: boolean };

const ClaimsSchema = z.object({
  sub: z.uuid(),
  is_anonymous: z.boolean().optional(),
});

export function viewerFromClaims(claims: unknown): Viewer | null {
  const parsed = ClaimsSchema.safeParse(claims);
  if (!parsed.success) return null;
  return { authUserId: parsed.data.sub, isAnonymous: parsed.data.is_anonymous ?? false };
}

/** The current viewer, or null when signed out. getClaims() verifies the token; getSession() would not. */
export async function getViewer(): Promise<Viewer | null> {
  // Per-request only: the session check reads cookies and the clock, which must never be prerendered.
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  return viewerFromClaims(data.claims);
}
