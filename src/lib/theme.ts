/**
 * Light or dark, as the visitor chose it in the profile menu or at the foot of a public page. "auto" follows the device
 * and is what counts until they choose. The choice is kept in this browser only; the server never learns it.
 */
export const THEMES = ["light", "dark", "auto"] as const;
export type Theme = (typeof THEMES)[number];

const KEY = "theme";
const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

/**
 * Runs in every page's head, before anything is drawn, so a dark page never flashes white first. It applies the choice
 * that is stored, and again whenever another tab changes it (the key is null when the whole storage was emptied). A
 * browser that refuses storage keeps following the device.
 */
export const THEME_SCRIPT = `(function () {
  function apply(theme) {
    if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  }
  try { apply(localStorage.getItem("${KEY}")); } catch (e) {}
  addEventListener("storage", function (e) { if (e.key === "${KEY}" || e.key === null) apply(e.newValue); });
})()`;

/** What the page shows now. */
export function currentTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  return isTheme(theme) ? theme : "auto";
}

export function chooseTheme(theme: Theme) {
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Without storage the choice lasts until the page is loaded again.
  }
}

/** Calls back whenever the theme changes. Returns how to stop. */
export function watchTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}
