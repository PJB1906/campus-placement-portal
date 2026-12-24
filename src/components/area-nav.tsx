"use client";
/**
 * The menu of a role area: above the page, or a list beside it from 1024px. On a phone it wraps onto a second line
 * instead of scrolling sideways, so every page is in sight, and has no icons, which leaves room for the names.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import type { Role } from "@/generated/prisma/enums";
import { ROLE_TITLE } from "@/lib/roles";

/** The role's overview comes first; a page that is not in the menu belongs to it. */
const MENU: Record<Role, { href: string; label: string; icon: IconName }[]> = {
  STUDENT: [
    { href: "/student", label: "Overview", icon: "grid" },
    { href: "/student/drives", label: "Find drives", icon: "search" },
    { href: "/student/applications", label: "Your applications", icon: "checklist" },
  ],
  RECRUITER: [
    { href: "/recruiter", label: "Overview", icon: "grid" },
    { href: "/recruiter/jobs/new", label: "Post a job", icon: "plus" },
  ],
  OFFICER: [
    { href: "/officer", label: "Overview", icon: "grid" },
    { href: "/officer/drives", label: "Drive requests", icon: "inbox" },
    { href: "/officer/applications", label: "Applications", icon: "checklist" },
    { href: "/officer/reports", label: "Reports", icon: "bars" },
    { href: "/officer/reconciliation", label: "Reconciliation", icon: "shield" },
    { href: "/officer/usage", label: "Usage", icon: "pulse" },
  ],
};

export function AreaNav({ role }: { role: Role }) {
  return <AreaMenu role={role} pathname={usePathname()} />;
}

/** `pathname` is null while the address is not known yet; then no item is marked. */
export function AreaMenu({ role, pathname }: { role: Role; pathname: string | null }) {
  const items = MENU[role];
  const current = pathname === null ? undefined : (items.find((item) => item.href === pathname) ?? items[0]);
  return (
    <nav aria-label={`${ROLE_TITLE[role]} pages`}>
      <ul className="flex flex-wrap gap-1 px-1 pb-2 sm:px-5 lg:flex-col lg:px-4 lg:pb-4">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item !== current ? undefined : item.href === pathname ? "page" : "true"}
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 font-medium whitespace-nowrap text-muted transition-colors duration-150 hover:bg-subtle hover:text-foreground aria-[current]:bg-primary-soft aria-[current]:text-primary-strong"
            >
              <Icon name={item.icon} className="size-5 max-sm:hidden" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
