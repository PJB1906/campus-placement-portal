/**
 * Which pages need a session or a role, and where the proxy sends visitors who lack them.
 * The proxy only sees the session and the active-role cookie; pages and actions still load the
 * profile from the database and check again (src/lib/auth/actor.ts).
 */
import type { Role } from "@/generated/prisma/enums";

export const ROLE_HOME: Record<Role, string> = { STUDENT: "/student", RECRUITER: "/recruiter", OFFICER: "/officer" };

export type Access = { kind: "public" } | { kind: "signed-in" } | { kind: "role"; role: Role };

const SIGNED_IN_ONLY = ["/account", "/onboarding"];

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
  if (!visitor.signedIn) return "/";
  if (access.kind === "signed-in") return null;
  if (visitor.activeRole === access.role) return null;
  return visitor.activeRole ? ROLE_HOME[visitor.activeRole] : "/onboarding";
}
