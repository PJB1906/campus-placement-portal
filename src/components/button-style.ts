/** The look of every button, and of every link that looks like one. A page has one primary button at most, or one per item of a list. */
const SHAPE =
  "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";
const LOOK = {
  primary: "bg-primary text-on-primary hover:bg-primary-strong active:opacity-80",
  secondary: "border border-control bg-card text-foreground hover:bg-subtle active:bg-border",
  /** For a step that can't be undone. */
  danger: "border border-danger bg-card text-danger hover:bg-danger-soft active:opacity-80",
};

const NORMAL = `${SHAPE} px-4 py-2`;
export const BUTTON = {
  primary: `${NORMAL} ${LOOK.primary}`,
  secondary: `${NORMAL} ${LOOK.secondary}`,
  danger: `${NORMAL} ${LOOK.danger}`,
};

const SMALL = `${SHAPE} px-3 py-1 text-sm`;
/** Low enough to stand in the bar of a title. On a touch screen it is as tall as any other. */
export const SMALL_BUTTON = { primary: `${SMALL} ${LOOK.primary}`, secondary: `${SMALL} ${LOOK.secondary}` };

/** A link on the brand's colour, at the top of the public pages. */
export const BRAND_LINK =
  "inline-flex items-center gap-2 rounded-lg px-3 py-2 font-medium transition-colors duration-150 hover:bg-brand-raised";

/** A link in text or on its own line. */
export const TEXT_LINK = "text-primary underline underline-offset-4 hover:text-primary-strong";
