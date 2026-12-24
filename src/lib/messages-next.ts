import { cookies } from "next/headers";
import { MESSAGE_COOKIE, type LeftMessage } from "@/lib/messages";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase/config";

/**
 * For an action that goes on to another page: leaves a message for it. The page's script reads the cookie and removes
 * it, so unlike the session's cookies this one is open to scripts. If nobody picks it up, it is gone after a minute.
 */
export async function leaveMessage(name: LeftMessage): Promise<void> {
  (await cookies()).set(MESSAGE_COOKIE, name, { ...SESSION_COOKIE_OPTIONS, httpOnly: false, path: "/", maxAge: 60 });
}
