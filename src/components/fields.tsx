/** Labelled form inputs. Limits mirror src/lib/validation.ts; the server checks again. */
import Link from "next/link";
import type { Actor } from "@/lib/auth/action-core";
import { ROLE_LABEL } from "@/lib/demo/world";

const INPUT =
  "w-full rounded border border-zinc-400 bg-white px-3 py-2 text-base dark:border-zinc-600 dark:bg-zinc-900";

export function TextField({
  name,
  label,
  defaultValue,
  maxLength,
  required = true,
  hint,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  maxLength: number;
  required?: boolean;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">
        {label}
        {!required && <span className="font-normal text-zinc-500"> (optional)</span>}
      </span>
      <input name={name} defaultValue={defaultValue} maxLength={maxLength} required={required} className={INPUT} />
      {hint && <span className="text-sm text-zinc-600 dark:text-zinc-400">{hint}</span>}
    </label>
  );
}

export function SelectField({
  name,
  label,
  options,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="font-medium">{label}</span>
      <select name={name} required className={INPUT}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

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
