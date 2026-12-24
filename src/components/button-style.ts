/** The look of every button, and of every link that looks like one. A page has one primary button at most, or one per item of a list. */
const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

export const BUTTON = {
  primary: `${BASE} bg-primary text-on-primary hover:bg-primary-strong active:opacity-80`,
  secondary: `${BASE} border border-control bg-card text-foreground hover:bg-subtle active:bg-border`,
  /** For a step that can't be undone. */
  danger: `${BASE} border border-danger bg-card text-danger hover:bg-danger-soft active:opacity-80`,
};

/** A link or button in a menu: it shows its shape only when pointed at. */
export const QUIET =
  "inline-flex items-center gap-2 rounded-lg px-3 py-2 font-medium text-muted transition-colors duration-150 hover:bg-subtle hover:text-foreground active:bg-border";

/** A link in text or on its own line. */
export const TEXT_LINK = "text-primary underline underline-offset-4 hover:text-primary-strong";
