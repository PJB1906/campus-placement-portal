"use server";
/**
 * Sign-in and sign-out. The demo uses anonymous sign-in: each visitor gets a private account with
 * no email or password (owner decision, Phase 2 plan). Nothing about the visitor is logged.
 */
import { redirect } from "next/navigation";
import { createLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const log = createLogger("auth");

export async function startDemo(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInAnonymously();
  if (error) {
    log.warn("anonymous sign-in failed", { code: error.code ?? "unknown", status: error.status ?? 0 });
    redirect("/?error=signin");
  }
  redirect("/account");
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
