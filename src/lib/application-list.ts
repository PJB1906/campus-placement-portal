/** The officer's list of applications: the addresses its links lead to, and the numbers of its pages. */
import type { ApplicationFilterValues, ApplicationSort } from "@/lib/validation";

export type SortColumn = "student" | "job" | "cgpa" | "applied" | "status";

/** Where a click on a column starts: with the newest, the highest and the letter A. The next click turns it round. */
const FIRST: Record<SortColumn, ApplicationSort> = {
  student: "student",
  job: "job",
  cgpa: "-cgpa",
  applied: "-applied",
  status: "status",
};

export function nextSort(column: SortColumn, now: ApplicationSort): ApplicationSort {
  if (now !== FIRST[column]) return FIRST[column];
  return now.startsWith("-") ? column : `-${column}`;
}

/** The address of the list with these filters, in this order, on this page. What is as usual is left out. */
export function applicationsHref({
  sort,
  page,
  ...filters
}: ApplicationFilterValues & { sort?: ApplicationSort; page?: number }): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value);
  if (sort && sort !== "-applied") query.set("sort", sort);
  if (page && page > 1) query.set("page", String(page));
  return query.size > 0 ? `/officer/applications?${query}` : "/officer/applications";
}

/** The first page, the last one and those around the open one. Null stands for the ones left out in between. */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const all = Array.from({ length: pages }, (_, i) => i + 1);
  if (pages <= 7) return all;
  const shown = all.filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  return shown.flatMap((n, i) => {
    const left = n - (shown[i - 1] ?? 0) - 1;
    // One page left out would take as much room as the dots in its place.
    return left === 0 ? [n] : left === 1 ? [n - 1, n] : [null, n];
  });
}
