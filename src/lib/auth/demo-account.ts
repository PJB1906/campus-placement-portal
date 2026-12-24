/**
 * The account behind a visitor's demo: the one they have, or a new anonymous one, with no email or password (D15).
 * On the live site a new one also needs the token of Cloudflare's check (src/lib/captcha.ts), which Supabase
 * verifies. Nothing about the visitor is logged.
 */
import { clearActiveRole } from "@/lib/auth/actor";
import { getViewer } from "@/lib/auth/viewer";
import { CaptchaToken, turnstileSiteKey } from "@/lib/captcha";
import { createLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const log = createLogger("auth");

const PROBLEM = {
  signIn: "Could not start a demo account. Please try again in a minute.",
  captcha: "The check of your browser didn't go through, so you are not logged in. Please try again.",
  busy: "Too many demos were started in the last hour. Please try again later.",
};

export type DemoAccount = { ok: true; authUserId: string } | { ok: false; problem: string };

export async function openDemoAccount(captchaToken: unknown): Promise<DemoAccount> {
  // Use the account the visitor has, instead of opening (and orphaning) another one.
  const viewer = await getViewer();
  if (viewer) return { ok: true, authUserId: viewer.authUserId };

  const captcha = turnstileSiteKey() ? CaptchaToken.safeParse(captchaToken) : null;
  if (captcha && !captcha.success) return { ok: false, problem: PROBLEM.captcha };
  // A role cookie left over from an earlier, expired demo must not carry over.
  await clearActiveRole();

  const supabase = await createSupabaseServerClient();
  const { data, error } = captcha
    ? await supabase.auth.signInAnonymously({ options: { captchaToken: captcha.data } })
    : await supabase.auth.signInAnonymously();
  if (data.user && !error) return { ok: true, authUserId: data.user.id };

  log.warn("anonymous sign-in failed", { code: error?.code ?? "unknown", status: error?.status ?? 0 });
  // Only when a check was shown here: without one, trying it again is no help.
  if (captcha && error?.code === "captcha_failed") return { ok: false, problem: PROBLEM.captcha };
  // All visitors share one hourly limit, because Supabase sees this server and not each visitor.
  if (error?.code === "over_request_rate_limit") return { ok: false, problem: PROBLEM.busy };
  return { ok: false, problem: PROBLEM.signIn };
}
