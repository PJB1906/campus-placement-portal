/** Filters in one row above a list. They are sent in the page's address, so a filtered list can be linked and reloaded. */
import Link from "next/link";
import type { ReactNode } from "react";
import { BUTTON, TEXT_LINK } from "@/components/button-style";
import { Icon } from "@/components/icons";
import { CARD, Notice } from "@/components/page-parts";

export function FilterBar({
  label,
  current,
  clearHref,
  problem,
  children,
}: {
  label: string;
  /** The filters in the page's address. */
  current: object;
  /** The page without filters, while there is something to clear. */
  clearHref: string | null;
  problem: string | null;
  children: ReactNode;
}) {
  return (
    // The page stays in place when only its filters change, and a field uses its default value once. The key makes new
    // fields for new filters, so they never show others than the list does.
    <form
      key={JSON.stringify(current)}
      role="search"
      aria-label={label}
      method="get"
      className={`${CARD} flex flex-col gap-4 p-4 sm:p-6`}
    >
      {problem && (
        <Notice tone="danger" role="alert">
          {problem}
        </Notice>
      )}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        {children}
        <button type="submit" className={BUTTON.secondary}>
          <Icon name="filter" />
          Filter
        </button>
        {clearHref && (
          <Link href={clearHref} className={`py-2 ${TEXT_LINK}`}>
            Clear filters
          </Link>
        )}
      </div>
    </form>
  );
}

export function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    // 10rem wide at least, unless the bar itself is narrower: a phone with its text size turned up.
    <label className="flex min-w-[min(10rem,100%)] flex-1 flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
