/**
 * The acting profile for the current request. The visitor comes from verified claims (viewer.ts);
 * the active role comes from a cookie the visitor may change freely, because it can only ever
 * select one of the visitor's OWN profiles: the profile is looked up by (auth user id, role).
 */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Role } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/db";
import { loadActor } from "@/lib/demo/world";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/config";
import type { Actor } from "./action-core";
import { ACTIVE_ROLE_COOKIE, parseActiveRole } from "./actor-cookie";
import { ROLE_HOME, ROLE_LOGIN } from "./routes";
import { getViewer } from "./viewer";

export async function setActiveRole(role: Role): Promise<void> {
  (await cookies()).set(ACTIVE_ROLE_COOKIE, role, { ...SESSION_COOKIE_OPTIONS, path: "/" });
}

export async function clearActiveRole(): Promise<void> {
  (await cookies()).delete(ACTIVE_ROLE_COOKIE);
}

/** The role the cookie names. Only a claim: whether the visitor has that role is for the database to say. */
export async function claimedRole(): Promise<Role | null> {
  return parseActiveRole((await cookies()).get(ACTIVE_ROLE_COOKIE)?.value);
}

/**
 * The acting profile, or null when signed out, no role is active, or the visitor lacks that role. A page and the
 * frame around it both ask, so within one drawing of a page the answer is looked up once (React's `cache`). An
 * action, and the page drawn after it, look it up again.
 */
export const getActor = cache(async (): Promise<Actor | null> => {
  const viewer = await getViewer();
  if (!viewer) return null;
  const role = await claimedRole();
  if (!role) return null;
  return loadActor(getPrisma(), viewer.authUserId, role);
});

/** For pages in a role area: the actor with that role, or a redirect to where the visitor belongs. */
export async function requireActor(role: Role): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(ROLE_LOGIN[role]);
  if (actor.role !== role) redirect(ROLE_HOME[actor.role]);
  return actor;
}
