/** Figures and bars for the overviews and reports. A bar only helps the eye: its value is always written beside it. */
import type { CSSProperties, ReactNode } from "react";
import { CountUp } from "@/components/count-up";
import { Icon, type IconName } from "@/components/icons";
import { CARD } from "@/components/page-parts";

/**
 * The headline figures of an overview, each with an icon. On a phone the icon stands beside the figure and not beside
 * its name, which needs the whole width there.
 */
export function StatTiles({
  tiles,
}: {
  /** A value that isn't known yet is null. */
  tiles: { icon: IconName; label: string; value: number | null; unit?: "%"; hint?: string }[];
}) {
  return (
    // On a phone two in a row, or one if its text size is turned up.
    <dl className="in-turn grid grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))] gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
      {tiles.map((t) => (
        <div
          key={t.label}
          className={`${CARD} grid grid-cols-[1fr_auto] content-start items-center gap-x-2 p-3 sm:grid-cols-[auto_1fr] sm:content-center sm:gap-x-4 sm:p-4`}
        >
          <dt className="col-span-2 text-sm text-muted sm:col-span-1 sm:col-start-2">{t.label}</dt>{" "}
          <dd className="col-start-1 text-2xl font-bold sm:col-start-2">
            {t.value === null ? "–" : <CountUp value={t.value} unit={t.unit} />}
          </dd>
          {t.hint && <dd className="col-span-2 text-sm text-muted sm:col-span-1 sm:col-start-2">{t.hint}</dd>}
          <dd
            aria-hidden="true"
            className="col-start-2 row-start-2 flex size-9 items-center justify-center rounded-xl bg-primary-soft text-primary-strong sm:col-start-1 sm:row-span-3 sm:row-start-1 sm:size-12"
          >
            <Icon name={t.icon} className="size-6" />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A rate as a ring with the figure in its middle. The ring only helps the eye: the text says the same. */
export function Ring({ percent, children }: { percent: number; children: ReactNode }) {
  const circle = { cx: 18, cy: 18, r: 16, fill: "none", strokeWidth: 3, pathLength: 100 };
  return (
    <p className="relative flex aspect-square w-44 max-w-full shrink-0 flex-col items-center justify-center text-center">
      {/* A circle starts at its right; turned back by a quarter, it starts at the top. */}
      <svg aria-hidden="true" viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle {...circle} className="stroke-chart-track" />
        {/* The full ring is one line without an end: two ends that only meet leave a hairline between them. */}
        <circle
          {...circle}
          strokeDasharray={percent < 100 ? `${percent} 100` : undefined}
          style={{ "--percent": percent } as CSSProperties}
          className="animate-ring stroke-chart"
        />
      </svg>
      <span className="text-3xl font-bold">
        <CountUp value={percent} unit="%" />
      </span>{" "}
      <span className="max-w-28 text-sm text-muted">{children}</span>
    </p>
  );
}

/** The one figure a page is about, and what it counts. */
export function HeroFigure({ value, children, testId }: { value: number; children: ReactNode; testId?: string }) {
  return (
    <p data-testid={testId} className="flex flex-wrap items-baseline gap-x-3">
      <span className="text-5xl font-bold tracking-tight">
        <CountUp value={value} />
      </span>{" "}
      <span className="text-lg text-muted">{children}</span>
    </p>
  );
}

/** `share` is the part of the full width, from 0 to 1. Anything above 0 shows at least a sliver. */
export function Bar({ share }: { share: number }) {
  const percent = share > 0 ? Math.max(1, Math.round(share * 100)) : 0;
  return (
    <div aria-hidden="true" className="h-2.5 w-full rounded-r bg-chart-track">
      <div className="h-full animate-grow rounded-r bg-chart" style={{ width: `${percent}%` }} />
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
