"use client";
/**
 * Cloudflare's check of the browser (src/lib/captcha.ts), shown inside a login form that opens a new demo. It
 * tells the form how the check stands; the form sends the check's token to the server.
 *
 * A token is meant for one try and lasts a few minutes. Next keeps recent pages in the background, so the check and
 * its token are thrown away when the page goes out of sight, and coming back starts a new one.
 */
import Script from "next/script";
import { useEffect, useRef, useState } from "react";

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

/** `onChange` must stay the same function between renders (a state setter does), or the check starts again. */
export function BrowserCheck({ siteKey, onChange }: { siteKey: string; onChange: (check: Check) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const turnstile = window.turnstile;
    if (!loaded || !turnstile || !box.current) return;
    const widget = turnstile.render(box.current, {
      sitekey: siteKey,
      size: "flexible",
      "response-field": false, // the form carries the token itself
      callback: (token) => onChange({ state: "passed", token }),
      "expired-callback": () => onChange(RUNNING),
      "error-callback": () => onChange(FAILED),
    });
    return () => {
      onChange(RUNNING);
      if (widget) turnstile.remove(widget);
    };
  }, [loaded, siteKey, onChange]);

  return (
    <>
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        // A filter may answer with something else in the script's place: that loads, but brings no check.
        onReady={() => (window.turnstile ? setLoaded(true) : onChange(FAILED))}
        onError={() => onChange(FAILED)}
      />
      <div ref={box} />
    </>
  );
}
