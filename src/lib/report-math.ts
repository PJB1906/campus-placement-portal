/**
 * Small, pure calculations behind the officer's reports (PR 6.1). Reports are worked out from the
 * records every time (PLAN section 4); nothing here is stored.
 */

export type PackageStats = { offers: number; min: number; median: number; mean: number; max: number };

/** Count, lowest, median, average and highest of packages, in whole rupees; null with no packages. */
export function packageStats(packages: number[]): PackageStats | null {
  if (packages.length === 0) return null;
  const sorted = [...packages].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  const mean = sorted.reduce((sum, p) => sum + p, 0) / sorted.length;
  return {
    offers: sorted.length,
    min: sorted[0]!,
    median: Math.round(median),
    mean: Math.round(mean),
    max: sorted[sorted.length - 1]!,
  };
}

/** The top of a chart's scale: the first of 2, 4, 6, 8, 10, 20, 40… that holds `most`, so half of it is whole too. */
export function scaleTop(most: number): number {
  for (let unit = 1; ; unit *= 10) {
    for (const step of [2, 4, 6, 8, 10]) if (step * unit >= most) return step * unit;
  }
}

/** Placed as a percentage of registered, to one decimal; null when nobody is registered. */
export function placementRate(placed: number, registered: number): number | null {
  if (registered === 0) return null;
  return Math.round((placed / registered) * 1000) / 10;
}
