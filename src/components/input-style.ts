const BASE = "w-full rounded bg-white px-3 py-2 text-base dark:bg-zinc-900";

/** The red edge of a field in error: a text box, a list, or the box around a group of tick boxes. */
export const INVALID_EDGE = "border-2 border-red-700 dark:border-red-400";

/** The look of every text box and list, and the same one in error. */
export const INPUT = `${BASE} border border-zinc-500 dark:border-zinc-400`;
export const INPUT_INVALID = `${BASE} ${INVALID_EDGE}`;
