"use server";
/**
 * Sign-in and sign-out. The demo uses anonymous sign-in: each visitor gets a private account with
 * no email or password (D15). Nothing about the visitor is logged.
 */
import { redirect } from "next/navigation";
import { clearActiveRole } from "@/lib/auth/actor";
import { getViewer } from "@/lib/auth/viewer";
import { createLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const log = createLogger("auth");

export async function startDemo(): Promise<void> {
  // Already signed in: reuse the account instead of creating (and orphaning) another one.
  if (await getViewer()) redirect("/onboarding");
  // A role cookie left over from an earlier, expired demo must not carry over.
  await clearActiveRole();

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    log.warn("anonymous sign-in failed", { code: error.code ?? "unknown", status: error.status ?? 0 });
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
