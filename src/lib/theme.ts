/**
 * Light or dark, as the visitor chose it in the profile menu. "auto" follows the device and is what counts until they
 * choose. The choice is kept in this browser only; the server never learns it.
 */
export const THEMES = ["light", "dark", "auto"] as const;
export type Theme = (typeof THEMES)[number];

const KEY = "theme";
const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

/**
 * Runs in the page's head, before anything is drawn, so a dark page never flashes white first. It does the same as
 * `applyTheme` for a stored choice. A browser that refuses storage keeps following the device.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

/** What the page shows now. */
export function currentTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  return isTheme(theme) ? theme : "auto";
}

function applyTheme(theme: Theme) {
  if (theme === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function chooseTheme(theme: Theme) {
  applyTheme(theme);
  try {
    if (theme === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Without storage the choice lasts until the page is loaded again.
  }
}

/** Calls back whenever the theme changes, here or in another tab. Returns how to stop. */
export function watchTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  const fromOtherTab = (event: StorageEvent) => {
    // The key is null when the whole storage was emptied.
    if (event.key === KEY || event.key === null) applyTheme(isTheme(event.newValue) ? event.newValue : "auto");
  };
  window.addEventListener("storage", fromOtherTab);
  return () => {
    observer.disconnect();
    window.removeEventListener("storage", fromOtherTab);
  };
}
