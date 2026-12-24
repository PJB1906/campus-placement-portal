"use client";
/**
 * "Try the demo" behind Cloudflare's check (src/lib/captcha.ts). The button works once the check has passed, and
 * the check's token goes to the server with the form.
 *
 * A token works once and only for a few minutes. So each try gets a new check, and so does coming back to the page:
 * Next keeps recent pages in the background, and a check from before would no longer count.
 */
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { startDemo } from "@/app/actions/auth";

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

export function TryDemo({ siteKey }: { siteKey: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [tries, setTries] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const turnstile = window.turnstile;
    if (!loaded || !turnstile || !box.current) return;
    const widget = turnstile.render(box.current, {
      sitekey: siteKey,
      size: "flexible",
      "response-field": false, // the form below carries the token itself
      callback: (passed) => {
        setToken(passed);
        setFailed(false);
      },
      "expired-callback": () => setToken(null),
      "error-callback": () => {
        setToken(null);
        setFailed(true);
      },
    });
    return () => {
      setToken(null);
      if (widget) turnstile.remove(widget);
    };
  }, [loaded, siteKey, tries]);

  async function start(data: FormData) {
    try {
      await startDemo(data);
    } finally {
      setTries((n) => n + 1);
    }
  }

  return (
    <form action={start} className="flex flex-col gap-3">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        onReady={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
      <input type="hidden" name="captcha" value={token ?? ""} />
      <div ref={box} />
      {failed && (
        <p role="alert" className="text-red-700 dark:text-red-400">
          The check of your browser didn&apos;t work, so the demo can&apos;t start. Reload the page to try again. If you
          block scripts, allow challenges.cloudflare.com.
        </p>
      )}
      <StartButton ready={token !== null} failed={failed} />
      <noscript>The demo needs JavaScript.</noscript>
    </form>
  );
}

function StartButton({ ready, failed }: { ready: boolean; failed: boolean }) {
  const { pending } = useFormStatus();
  const progress = pending ? "Starting your demo…" : "Checking your browser. This usually takes a moment.";
  return (
    <>
      <p role="status" className="text-sm text-zinc-600 empty:sr-only dark:text-zinc-400">
        {pending || (!ready && !failed) ? progress : null}
      </p>
      <button
        type="submit"
        disabled={!ready || pending}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        Try the demo
      </button>
    </>
  );
}
