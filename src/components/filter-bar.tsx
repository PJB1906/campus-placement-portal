"use client";
/**
 * Filters in one row above a list. They are sent in the page's address, so a filtered list can be linked and reloaded.
 * Next's form changes the address without loading the whole page again, so the page itself has to say what was found
 * and where the keyboard goes on.
 */
import Form from "next/form";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { BUTTON, TEXT_LINK } from "@/components/button-style";
import { useFocusGoesOn } from "@/components/focus-goes-on";
import { CARD, Notice } from "@/components/page-parts";
import { SubmitButton } from "@/components/submit-button";

export function FilterBar({
  label,
  page,
  current,
  filtered,
  found,
  problem,
  children,
}: {
  label: string;
  /** The page with the list, without any filter. */
  page: string;
  /** What the page's address asks for now, by the names of the fields. */
  current: Record<string, string | number | undefined>;
  /** Whether there is something to clear. */
  filtered: boolean;
  /** What the list shows now, in words. A screen reader reads it out whenever it changes. */
  found: string;
  problem: string | null;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);

  // The page stays in place when only its address changes, and a field uses its default value once. So after Back or
  // "Clear filters" the fields are told what the address says. Not before it has changed: on a slow connection a
  // visitor may have typed something before this script ran.
  const address = useRef(current);
  useEffect(() => {
    if (address.current === current) return;
    address.current = current;
    for (const field of form.current?.querySelectorAll("input, select") ?? []) {
      const { name } = field as HTMLInputElement | HTMLSelectElement;
      (field as HTMLInputElement | HTMLSelectElement).value = String(current[name] ?? "");
    }
  }, [current]);

  return (
    <Form
      ref={form}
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
        {filtered && <ClearFilters href={page} />}
      </div>
      <p role="status" className="sr-only">
        {/* A new element for each address, so the same words twice are read out twice. */}
        <span key={JSON.stringify(current)}>{found}</span>
      </p>
    </Form>
  );
}

/** It goes away with the filters, so the keyboard goes on from the start of the page's content. */
function ClearFilters({ href }: { href: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  const done = useFocusGoesOn(link);
  return (
    <Link ref={link} href={href} onClick={done} className={`py-2 ${TEXT_LINK}`}>
      Clear filters
    </Link>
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
