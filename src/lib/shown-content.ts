/** The content of the page that is shown. Next keeps recent pages in the document, hidden, and they have one as well. */
export function shownContent(): HTMLElement | undefined {
  return [...document.querySelectorAll("main")].find((el) => el.getClientRects().length > 0);
}
