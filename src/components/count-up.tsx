"use client";
/**
 * A figure that counts up from zero when it comes into sight. The server sends the figure itself, so it is right without
 * this script, and it stays as it is wherever it can be seen already: it must never jump back to zero.
 */
import { useLayoutEffect, useRef } from "react";
import { formatCount } from "@/lib/format";

const TAKES = 800; // milliseconds

export function CountUp({ value, unit = "" }: { value: number; unit?: string }) {
  const text = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = text.current;
    if (!el) return;
    const show = (n: number) => {
      el.textContent = `${formatCount(n)}${unit}`;
    };
    // If the figure has just changed, the end of the count before (below) has put the old one back.
    show(value);
    // It can be seen already on a first page that was drawn before this script ran, and for a visitor who asks for less
    // motion. Everywhere else its part of the page is still see-through, because it has yet to arrive (globals.css).
    // Safari before 17.4 can't tell, so there nothing counts.
    if (el.checkVisibility?.({ opacityProperty: true }) ?? true) return;
    const start = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      const left = Math.max(0, 1 - (now - start) / TAKES);
      if (left === 0) return show(value);
      show(Math.round(value * (1 - left ** 3)));
      frame = requestAnimationFrame(next);
    });
    show(0);
    return () => {
      cancelAnimationFrame(frame);
      show(value);
    };
  }, [value, unit]);

  return <span ref={text}>{`${formatCount(value)}${unit}`}</span>;
}
