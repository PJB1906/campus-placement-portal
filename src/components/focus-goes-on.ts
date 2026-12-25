"use client";
import { useEffect, useRef, type RefObject } from "react";
import { shownContent } from "@/lib/shown-content";

/**
 * Once a step is done, the button that asked for it is often gone, and the browser would leave a keyboard user nowhere.
 * This takes them to the card the button was on, or to the start of the page's content if that card is gone as well.
 * Returns what to call when the step is done.
 */
export function useFocusGoesOn(button: RefObject<HTMLElement | null>): () => void {
  const done = useRef(false);
  useEffect(() => {
    const card = button.current?.closest("li");
    return () => {
      // Only if nothing else has the focus: the visitor may have moved on already.
      if (!done.current || document.activeElement !== document.body) return;
      const next = card?.isConnected ? card : shownContent();
      if (!next) return;
      next.tabIndex = -1;
      next.focus({ preventScroll: true });
    };
  }, [button]);
  return () => {
    done.current = true;
  };
}
