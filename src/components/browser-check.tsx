"use client";
/**
 * Cloudflare's check of the browser (src/lib/captcha.ts), shown inside a login form that opens a new demo. It
 * tells the form how the check stands; the form sends the check's token to the server.
 *
 * A token is meant for one try and lasts a few minutes. Next keeps recent pages in the background, so the check and
 * its token are thrown away when the page goes out of sight, and coming back starts a new one.
 */
import { useEffect, useRef } from "react";

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export type Check = { state: "running" } | { state: "passed"; token: string } | { state: "failed" };
export const RUNNING: Check = { state: "running" };
const FAILED: Check = { state: "failed" };

/** The part of Cloudflare's script that is used here. */
type Turnstile = {
  render: (
    box: HTMLElement,
    options: {
      sitekey: string;
      size: "flexible";
      "response-field": false;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string | undefined;
  remove: (widget: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

/**
 * Adds Cloudflare's script to the document, once for every login page that needs it. (Next's own Script component
 * never tells a second page about a script that the first one asked for and that is still loading, or that failed.)
 * After a failure the next login page tries again.
 */
function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    // A filter may answer with something else in the script's place: that loads, but brings no check.
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("no check in the script")));
    script.onerror = () => reject(new Error("the script did not load"));
    document.head.append(script);
  }).catch((problem: unknown) => {
    loading = null;
    throw problem;
  });
  return loading;
}

/** `onChange` must stay the same function between renders (a state setter does), or the check starts again. */
export function BrowserCheck({ siteKey, onChange }: { siteKey: string; onChange: (check: Check) => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let shown = true;
    let widget: string | undefined;
    loadTurnstile().then(
      (turnstile) => {
        if (!shown || !box.current) return;
        widget = turnstile.render(box.current, {
          sitekey: siteKey,
          size: "flexible",
          "response-field": false, // the form carries the token itself
          callback: (token) => onChange({ state: "passed", token }),
          "expired-callback": () => onChange(RUNNING),
          "error-callback": () => onChange(FAILED),
        });
      },
      () => {
        if (shown) onChange(FAILED);
      },
    );
    return () => {
      shown = false;
      onChange(RUNNING);
      if (widget) window.turnstile?.remove(widget);
    };
  }, [siteKey, onChange]);

  return <div ref={box} />;
}
