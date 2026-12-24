"use server";
/**
 * Sign-in and sign-out. The demo uses anonymous sign-in: each visitor gets a private account with
 * no email or password (D15). Nothing about the visitor is logged. On the live site a new demo also needs the
 * token of Cloudflare's check (src/lib/captcha.ts), which Supabase verifies.
 */
import { redirect } from "next/navigation";
import { clearActiveRole } from "@/lib/auth/actor";
import { getViewer } from "@/lib/auth/viewer";
import { CaptchaToken, turnstileSiteKey } from "@/lib/captcha";
import { createLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const log = createLogger("auth");

export async function startDemo(data: FormData): Promise<void> {
  // Already signed in: reuse the account instead of creating (and orphaning) another one.
  if (await getViewer()) redirect("/onboarding");
  const captcha = turnstileSiteKey() ? CaptchaToken.safeParse(data.get("captcha")) : null;
  if (captcha && !captcha.success) redirect("/?error=captcha");
  // A role cookie left over from an earlier, expired demo must not carry over.
  await clearActiveRole();

  const supabase = await createSupabaseServerClient();
  const { error } = captcha
    ? await supabase.auth.signInAnonymously({ options: { captchaToken: captcha.data } })
    : await supabase.auth.signInAnonymously();
  if (error) {
    log.warn("anonymous sign-in failed", { code: error.code ?? "unknown", status: error.status ?? 0 });
    // Only when a check was shown here: without one, trying it again is no help.
    if (captcha && error.code === "captcha_failed") redirect("/?error=captcha");
    // All visitors share one hourly limit, because Supabase sees this server and not each visitor.
    if (error.code === "over_request_rate_limit") redirect("/?error=busy");
    redirect("/?error=signin");
  }
  redirect("/onboarding");
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) log.warn("sign-out failed", { code: error.code ?? "unknown", status: error.status ?? 0 });
  await clearActiveRole();
  redirect("/");
}
