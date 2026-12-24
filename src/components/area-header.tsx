import Link from "next/link";
import { logOut } from "@/app/actions/login";
import type { Actor } from "@/lib/auth/action-core";
import { LOGIN } from "@/lib/auth/routes";
import { ROLE_LABEL } from "@/lib/roles";

/** Top of every role area: who is logged in, and the ways to switch or log out. */
export function AreaHeader({ actor }: { actor: Actor }) {
  return (
    <nav
      aria-label="Demo"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-zinc-300 pb-3 text-sm dark:border-zinc-700"
    >
      <span data-testid="logged-in-as">
        Logged in as <strong>{ROLE_LABEL[actor.role]}</strong>: {actor.fullName}
      </span>
      <Link href={LOGIN} className="underline">
        Switch role
      </Link>
      <Link href="/account" className="underline">
        Account
      </Link>
      <form action={logOut}>
        <button type="submit" className="cursor-pointer underline">
          Log out
        </button>
      </form>
    </nav>
  );
}
