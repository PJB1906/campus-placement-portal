import Link from "next/link";
import type { Actor } from "@/lib/auth/action-core";
import { ROLE_LABEL } from "@/lib/demo/world";

/** Top of every role area: who is acting, and the way to switch. */
export function AreaHeader({ actor }: { actor: Actor }) {
  return (
    <nav
      aria-label="Demo"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-zinc-300 pb-3 text-sm dark:border-zinc-700"
    >
      <span data-testid="acting-as">
        Acting as <strong>{ROLE_LABEL[actor.role]}</strong>: {actor.fullName}
      </span>
      <Link href="/onboarding" className="underline">
        Switch role
      </Link>
      <Link href="/account" className="underline">
        Account
      </Link>
    </nav>
  );
}
