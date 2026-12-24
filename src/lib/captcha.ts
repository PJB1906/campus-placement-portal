/**
 * Cloudflare Turnstile, which keeps scripts from opening demo accounts in bulk (D15, D24). It is on only where
 * TURNSTILE_SITE_KEY is set: the live site. The site key is public. The secret that belongs to it is known only to
 * Supabase, which verifies each token during sign-in.
 */
import { z } from "zod";

export function turnstileSiteKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY || null;
}

/** Cloudflare's tokens are at most 2048 characters long. */
export const CaptchaToken = z.string().min(1).max(2048);
