/**
 * Which pages need a session or a role, and where the proxy sends visitors who lack them.
 * The proxy only sees the session and the active-role cookie; pages and actions still load the
 * profile from the database and check again (src/lib/auth/actor.ts).
 */
import type { Role } from "@/generated/prisma/enums";

export const ROLE_HOME: Record<Role, string> = { STUDENT: "/student", RECRUITER: "/recruiter", OFFICER: "/officer" };

/** Each role's own page for the visitor's profile, college or company, and name. */
export const ROLE_SETTINGS: Record<Role, string> = {
  STUDENT: "/student/settings",
  RECRUITER: "/recruiter/settings",
  OFFICER: "/officer/settings",
};

/** The page where a visitor picks a role to log in to, and each role's own login page (D25). */
export const LOGIN = "/login";
export const ROLE_LOGIN: Record<Role, string> = {
  STUDENT: "/login/student",
  RECRUITER: "/login/recruiter",
  OFFICER: "/login/officer",
};

export type Access = { kind: "public" } | { kind: "signed-in" } | { kind: "role"; role: Role };

const SIGNED_IN_ONLY = ["/account"];

function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function accessFor(pathname: string): Access {
  for (const [role, home] of Object.entries(ROLE_HOME) as [Role, string][]) {
    if (under(pathname, home)) return { kind: "role", role };
  }
  if (SIGNED_IN_ONLY.some((prefix) => under(pathname, prefix))) return { kind: "signed-in" };
  return { kind: "public" };
}

/** Where to send the visitor instead, or null to let the request through. */
export function redirectFor(access: Access, visitor: { signedIn: boolean; activeRole: Role | null }): string | null {
  if (access.kind === "public") return null;
  if (access.kind === "signed-in") return visitor.signedIn ? null : LOGIN;
  // Without a session the role cookie means nothing: it may be left over from a demo that has ended.
  const activeRole = visitor.signedIn ? visitor.activeRole : null;
  if (activeRole === access.role) return null;
  return activeRole ? ROLE_HOME[activeRole] : ROLE_LOGIN[access.role];
}
