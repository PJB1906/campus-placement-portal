"use client";
/** Where a short message confirms a step (src/lib/messages.ts): at the bottom of every page, for five seconds. */
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Icon } from "@/components/icons";
import { clearMessage, currentMessage, leftMessage, MESSAGE_COOKIE, say, watchMessages } from "@/lib/messages";

/** How long a message stays, and how long before that it starts to fade, in milliseconds. */
const STAYS = 5000;
const FADES = 200;

export function Messages() {
  const message = useSyncExternalStore(watchMessages, currentMessage, () => null);
  const pathname = usePathname();

  // On arriving at a page: did the one before leave a message for it?
  useEffect(() => {
    const left = leftMessage(document.cookie);
    if (!left) return;
    document.cookie = `${MESSAGE_COOKIE}=; path=/; max-age=0`;
    say(left);
  }, [pathname]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(clearMessage, STAYS);
    return () => clearTimeout(timer);
  }, [message]);

  return (
    // Always on the page, so that a screen reader reads out what is put into it. Clicks go through to the page below.
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-center sm:bottom-6">
      {message && (
        <p
          key={message.id}
          data-testid="message"
          className="flex items-center gap-3 rounded-xl bg-foreground px-5 py-3 font-medium text-background shadow-lg"
          style={{
            animation: `arrive 460ms var(--ease-lively), appear ${FADES}ms ease-in ${STAYS - FADES}ms reverse forwards`,
          }}
        >
          <Icon name="check" />
          {message.text}
        </p>
      )}
    </div>
  );
}
