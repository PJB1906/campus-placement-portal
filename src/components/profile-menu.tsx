"use client";
/**
 * The visitor's sign at the top of every page of a role, and the menu behind it: who is logged in, the settings,
 * straight to another role, light or dark, the account and out. It closes with Escape, with a click beside it, and
 * when the focus or the visitor moves on.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { logIn, logOut } from "@/app/actions/login";
import { Icon, ROLE_ICON, type IconName } from "@/components/icons";
import { SubmitButton } from "@/components/submit-button";
import { ThemeChoice } from "@/components/theme-choice";
import type { Role } from "@/generated/prisma/enums";
import { ROLE_LOGIN, ROLE_SETTINGS } from "@/lib/auth/routes";
import { initials } from "@/lib/format";
import { ROLE_LABEL, ROLE_ORDER, ROLE_TITLE } from "@/lib/roles";

const ENTRY =
  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left font-medium transition-colors duration-150 hover:bg-subtle active:bg-border";
const PART = "border-t border-border pt-1.5 pb-1.5";

export function ProfileMenu({
  name,
  role,
  place,
  roles,
}: {
  name: string;
  role: Role;
  /** The college or company the visitor acts for. */
  place: string | null;
  /** The roles this demo has already. */
  roles: Role[];
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const whole = useRef<HTMLDivElement>(null);
  const sign = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  // Another page closes it, however the visitor got there: the browser's Back button too. This runs when the path has
  // changed, and also when Next puts the page out of sight.
  const pathname = usePathname();
  useEffect(() => () => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const beside = (event: PointerEvent) => {
      if (!whole.current?.contains(event.target as Node)) setOpen(false);
    };
    // Heard on the whole page: after a click on words in the menu, the focus is no longer in it.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      sign.current?.focus();
    };
    document.addEventListener("pointerdown", beside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", beside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div
      ref={whole}
      className="relative min-w-0"
      onBlur={(event) => {
        // Nothing takes the focus when the visitor clicks on plain text; that is not leaving.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <button
        ref={sign}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen(!open)}
        title={name}
        className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors duration-150 hover:bg-brand-raised lg:hover:bg-subtle"
      >
        {/* On a phone with very large text there is room for the sign only. The menu has the name too. */}
        <span data-testid="logged-in-as" className="min-w-0 max-lg:text-right @max-[11rem]:sr-only">
          <span className="block text-sm lg:text-muted">Logged in as {ROLE_LABEL[role]}</span>{" "}
          <strong className="line-clamp-2 text-sm font-semibold">{name}</strong>
        </span>
        <span className="sr-only"> (profile menu)</span>
        <Initials name={name} className="size-10 text-sm lg:order-first" />
        <Icon
          name="chevron"
          className={`size-4 transition-transform duration-200 ${open ? "-rotate-90" : "rotate-90"}`}
        />
      </button>

      <div
        id={menuId}
        role="group"
        aria-label="Profile menu"
        className={`absolute top-full right-0 mt-2 max-h-[calc(100dvh-6rem)] w-72 max-w-[calc(100vw-2rem)] origin-top-right overflow-y-auto rounded-xl border border-border bg-card p-1.5 text-foreground shadow-lg transition-[opacity,scale,translate,visibility] [--ring:var(--primary-strong)] ${open ? "visible scale-100 opacity-100 duration-300 ease-lively" : "invisible -translate-y-2 scale-95 opacity-0 duration-150 ease-in"}`}
      >
        <div className="flex items-center gap-3 px-3 py-2.5">
          <Initials name={name} className="size-10 text-sm" />
          <p className="min-w-0">
            <strong className="block font-semibold">{name}</strong>
            <span className="block text-sm text-muted">
              {ROLE_TITLE[role]}
              {place && `, ${place}`}
            </span>
          </p>
        </div>
        <div className={PART}>
          <EntryLink href={ROLE_SETTINGS[role]} icon="gear" onFollow={close}>
            Profile and settings
          </EntryLink>
          <EntryLink href="/account" icon="user" onFollow={close}>
            Account
          </EntryLink>
        </div>
        <div className={PART}>
          <p className="px-3 pt-1 pb-0.5 text-sm text-muted">Other roles in your demo</p>
          {ROLE_ORDER.filter((other) => other !== role).map((other) =>
            roles.includes(other) ? (
              <form key={other} action={logIn}>
                <input type="hidden" name="role" value={other} />
                <SubmitButton icon={ROLE_ICON[other]} iconClassName="text-muted" className={ENTRY}>
                  Switch to {ROLE_LABEL[other]}
                </SubmitButton>
              </form>
            ) : (
              <EntryLink key={other} href={ROLE_LOGIN[other]} icon={ROLE_ICON[other]} onFollow={close}>
                Set up {ROLE_LABEL[other]}
              </EntryLink>
            ),
          )}
        </div>
        <div className={PART}>
          <ThemeChoice />
        </div>
        <form action={logOut} className={PART}>
          <SubmitButton icon="logout" iconClassName="text-muted" className={ENTRY}>
            Log out
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

/** A round sign with the initials. It only stands for the name beside it. */
function Initials({ name, className }: { name: string; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-primary-strong ${className}`}
    >
      {initials(name)}
    </span>
  );
}

function EntryLink({
  href,
  icon,
  onFollow,
  children,
}: {
  href: string;
  icon: IconName;
  onFollow: () => void;
  children: ReactNode;
}) {
  return (
    <Link href={href} onClick={onFollow} className={ENTRY}>
      <Icon name={icon} className="size-5 text-muted" />
      {children}
    </Link>
  );
}
