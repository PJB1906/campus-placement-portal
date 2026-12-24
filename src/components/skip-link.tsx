"use client";
/** The first stop for a keyboard: jumps over the menu, straight to the page's own content. */
import type { MouseEvent } from "react";

export function SkipLink() {
  function skip(event: MouseEvent<HTMLAnchorElement>) {
    // Next keeps recent pages in the document, hidden, so take the one that is shown.
    const main = [...document.querySelectorAll("main")].find((el) => el.checkVisibility());
    if (!main) return;
    event.preventDefault();
    main.focus();
  }
  return (
    <a
      href="#content"
      onClick={skip}
      className="sr-only rounded-lg bg-primary font-semibold text-on-primary focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10 focus:px-4 focus:py-2"
    >
      Skip to main content
    </a>
  );
}
