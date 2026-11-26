/** The active-role cookie, shared by the proxy (no database access) and server code. */
import type { Role } from "@/generated/prisma/enums";
import { RoleInput } from "@/lib/validation";

export const ACTIVE_ROLE_COOKIE = "demo_role";

export function parseActiveRole(value: string | undefined): Role | null {
  const parsed = RoleInput.safeParse(value);
  return parsed.success ? parsed.data : null;
}
