/**
 * Grey shapes in place of a page's content, roughly as the content will stand there, so little moves when it arrives.
 * They wait a moment before they show: many pages are there sooner than that.
 */
import type { ReactNode } from "react";

function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-xl bg-subtle ${className}`} />;
}

const TITLE_BAR = <Block className="h-11" />;
const TWO_PARTS = "grid gap-6 xl:grid-cols-[2fr_1fr]";

const SHAPES = {
  /** A role's overview: the greeting, four figures, and two parts side by side. */
  overview: (
    <>
      <Block className="h-72 sm:h-64" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Block className="h-26" />
        <Block className="h-26" />
        <Block className="h-26" />
        <Block className="h-26" />
      </div>
      <div className={TWO_PARTS}>
        <Block className="h-80" />
        <Block className="h-80" />
      </div>
    </>
  ),
  /** Filters, and a list below them. */
  filters: (
    <>
      <Block className="h-72 sm:h-44 lg:h-28" />
      {TITLE_BAR}
      <Block className="h-80" />
    </>
  ),
  /** A list of cards. */
  cards: (
    <>
      {TITLE_BAR}
      <Block className="h-56" />
      <Block className="h-56" />
    </>
  ),
  /** Two parts side by side. */
  parts: (
    <div className={TWO_PARTS}>
      <Block className="h-96" />
      <Block className="h-72" />
    </div>
  ),
  /** The three roles to log in to. */
  roles: (
    <div className="grid gap-4 lg:grid-cols-3">
      <Block className="h-64" />
      <Block className="h-64" />
      <Block className="h-64" />
    </div>
  ),
  /** One part after another. */
  panels: (
    <>
      <Block className="h-64" />
      <Block className="h-40" />
      <Block className="h-40" />
    </>
  ),
  /** A form. */
  form: <Block className="h-72" />,
} satisfies Record<string, ReactNode>;

export function Loading({ shape, label = "Loading…" }: { shape: keyof typeof SHAPES; label?: string }) {
  return (
    <div className="animate-wait">
      <p className="sr-only">{label}</p>
      <div aria-hidden="true" className="flex flex-col gap-6">
        {SHAPES[shape]}
      </div>
    </div>
  );
}
