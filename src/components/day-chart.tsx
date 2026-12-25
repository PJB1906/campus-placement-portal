/**
 * One column per day, oldest first. Pointing at a day shows its count, but nothing depends on that: a screen reader
 * reads every day, and the page has the same numbers as a table.
 */
import { formatCount, formatDate } from "@/lib/format";
import { scaleTop } from "@/lib/report-math";

export function DayChart({
  days,
  label,
}: {
  days: { day: string; count: number }[];
  label: (count: number) => string;
}) {
  const top = scaleTop(Math.max(0, ...days.map((d) => d.count)));
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-sm text-muted">
      <div aria-hidden="true" className="flex h-48 flex-col justify-between text-right leading-none tabular-nums">
        <span>{formatCount(top)}</span>
        <span>{formatCount(top / 2)}</span>
        <span>0</span>
      </div>
      <div className="relative my-1.5 border-b border-control">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-border" />
        <div aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-border" />
        <ul className="flex h-full items-end gap-0.5">
          {days.map((d, i) => (
            <li key={d.day} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
              <span className="sr-only">
                {formatDate(d.day)}: {label(d.count)}
              </span>
              <span
                aria-hidden="true"
                className="w-full max-w-6 animate-rise rounded-t bg-chart transition-colors duration-150 group-hover:bg-primary-strong"
                style={{ height: d.count === 0 ? 0 : `max(2px, ${(d.count / top) * 100}%)` }}
              />
              {/* It stands beside its day, on the side of the middle, so it never sticks out of the card. */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute top-0 z-10 hidden w-max rounded-lg border border-border bg-card px-3 py-2 group-hover:block ${i < days.length / 2 ? "left-full" : "right-full"}`}
              >
                <strong className="block text-base font-semibold text-foreground">{label(d.count)}</strong>
                {formatDate(d.day)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="col-start-2 flex justify-between gap-4">
        <span>{formatDate(days[0]!.day)}</span>
        <span>{formatDate(days.at(-1)!.day)}</span>
      </div>
    </div>
  );
}
