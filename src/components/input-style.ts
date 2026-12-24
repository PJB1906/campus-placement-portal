const BASE = "w-full rounded-lg bg-card px-3 py-2 text-base";

/** The red edge of a field in error: a text box, a list, or the box around a group of tick boxes. */
export const INVALID_EDGE = "border-2 border-danger";

/** The look of every text box and list, and the same one in error. */
export const INPUT = `${BASE} border border-control hover:border-foreground`;
export const INPUT_INVALID = `${BASE} ${INVALID_EDGE}`;
