/** Figures and bars for the overviews and reports. A bar only helps the eye: its value is always written beside it. */
import type { ReactNode } from "react";
import { CARD } from "@/components/page-parts";

/** The headline figures of an overview, four in a row. */
export function StatTiles({ tiles }: { tiles: { label: string; value: string | number; hint?: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className={`${CARD} flex flex-col gap-1 p-4`}>
          <dt className="text-sm text-muted">{t.label}</dt> <dd className="text-3xl font-semibold">{t.value}</dd>
          {t.hint && <dd className="text-sm text-muted">{t.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** The one figure a page is about, and what it counts. */
export function HeroFigure({
  value,
  children,
  testId,
}: {
  value: string | number;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <p data-testid={testId} className="flex flex-wrap items-baseline gap-x-3">
      <span className="text-5xl font-semibold">{value}</span> <span className="text-lg text-muted">{children}</span>
    </p>
  );
}

/** `share` is the part of the full width, from 0 to 1. Anything above 0 shows at least a sliver. */
export function Bar({ share }: { share: number }) {
  const percent = share > 0 ? Math.max(1, Math.round(share * 100)) : 0;
  return (
    <div aria-hidden="true" className="h-2.5 w-full rounded-r bg-chart-track">
      <div className="h-full rounded-r bg-chart" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** One bar per row, all in one colour because they show one measure. */
export function BarList({
  rows,
  full,
}: {
  rows: { key: string; label: ReactNode; amount: number; value: string }[];
  /** What a full bar stands for: the total that the rows are parts of, or 100 for a rate. */
  full: number;
}) {
  return (
    <ul className="flex flex-col gap-4">
      {rows.map((r) => (
        <li key={r.key} className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-4">
            <span className="min-w-0">
              {r.label}
              <span className="sr-only">: </span>
            </span>
            <span className="shrink-0 font-semibold">{r.value}</span>
          </span>
          <Bar share={full > 0 ? r.amount / full : 0} />
        </li>
      ))}
    </ul>
  );
}
