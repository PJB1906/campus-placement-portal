/**
 * Filters in one row above a list. They are sent in the page's address, so a filtered list can be linked and reloaded.
 * Next's form changes the address without loading the whole page again.
 */
import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import { BUTTON, TEXT_LINK } from "@/components/button-style";
import { CARD, Notice } from "@/components/page-parts";
import { SubmitButton } from "@/components/submit-button";

export function FilterBar({
  label,
  page,
  current,
  filtered,
  problem,
  children,
}: {
  label: string;
  /** The page with the list, without any filter. */
  page: string;
  /** What the page's address asks for now. */
  current: object;
  /** Whether there is something to clear. */
  filtered: boolean;
  problem: string | null;
  children: ReactNode;
}) {
  return (
    // The page stays in place when only its filters change, and a field uses its default value once. The key makes new
    // fields when the address changes, so they match the list again.
    <Form
      key={JSON.stringify(current)}
      action={page}
      role="search"
      aria-label={label}
      className={`${CARD} flex flex-col gap-4 p-4 sm:p-6`}
    >
      {problem && (
        <Notice tone="danger" role="alert">
          {problem}
        </Notice>
      )}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        {children}
        <SubmitButton icon="filter" className={BUTTON.secondary}>
          Filter
        </SubmitButton>
        {filtered && (
          <Link href={page} className={`py-2 ${TEXT_LINK}`}>
            Clear filters
          </Link>
        )}
      </div>
    </Form>
  );
}

export function Filter({
  label,
  className = "flex",
  children,
}: {
  label: string;
  /** Where it is shown: a value goes along with the others even while its field is out of sight. */
  className?: string;
  children: ReactNode;
}) {
  return (
    // 10rem wide at least, unless the bar itself is narrower: a phone with its text size turned up.
    <label className={`${className} min-w-[min(10rem,100%)] flex-1 flex-col gap-1`}>
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
