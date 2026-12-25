/**
 * Short messages that confirm a step, such as "Job posted.". One place on the page shows them
 * (src/components/messages.tsx), and they leave by themselves, so they only repeat what the page shows too. A problem
 * is never reported this way.
 *
 * A step that stays on its page hands its message to `say`. A step that goes on to another page can't: there the server
 * leaves the message's name in a cookie (src/lib/messages-next.ts), and the page it leads to picks it up.
 */

/** What can be left for the next page. The cookie only names one of these, so nobody can put other words into it. */
export const LEFT = {
  posted: "Job posted.",
  deleted: "Job deleted.",
  applied: "Application sent.",
  loggedOut: "You are logged out.",
  ended: "Your demo is closed.",
} as const;
export type LeftMessage = keyof typeof LEFT;

export const MESSAGE_COOKIE = "message";

/** The message that was left in a page's cookies (`document.cookie`), or null. */
export function leftMessage(cookies: string): string | null {
  const name = new RegExp(`(?:^|; )${MESSAGE_COOKIE}=(\\w+)`).exec(cookies)?.[1];
  return name && Object.hasOwn(LEFT, name) ? LEFT[name as LeftMessage] : null;
}

/** The message on the page now. Each one has a number of its own, so the same words twice are two messages. */
type Message = { id: number; text: string };
let message: Message | null = null;
let lastId = 0;
const watchers = new Set<() => void>();

function show(next: Message | null) {
  message = next;
  for (const tell of watchers) tell();
}

export const say = (text: string) => show({ id: ++lastId, text });
export const clearMessage = () => show(null);
export const currentMessage = () => message;

/** Calls back whenever the message changes. Returns how to stop. */
export function watchMessages(onChange: () => void): () => void {
  watchers.add(onChange);
  return () => watchers.delete(onChange);
}
