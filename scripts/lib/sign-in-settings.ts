/**
 * Reads two answers of the live Supabase project: its public list of sign-in settings, and what it says to an
 * anonymous sign-in with a made-up CAPTCHA token. Only a refusal of that token proves that the CAPTCHA is enforced;
 * the check on the page would look the same without it.
 */
import type { CheckResult } from "./live-checks";

export function judgeSignIn(settings: unknown, answer: { status: number; body: unknown }): CheckResult[] {
  const { code, error_code } = (answer.body ?? {}) as { code?: unknown; error_code?: unknown };
  const enforced = [code, error_code].includes("captcha_failed");
  const external = (settings as { external?: Record<string, unknown> } | null)?.external;
  const others = Object.entries(external ?? {}).filter(([way, on]) => on === true && way !== "anonymous_users");
  return [
    { name: "CAPTCHA", problem: enforced ? null : `a made-up token was not refused (answered ${answer.status})` },
    {
      name: "other ways to sign in",
      problem: !external
        ? "the settings could not be read"
        : others.length > 0
          ? `switched on: ${others.map(([way]) => way).join(", ")}`
          : null,
    },
  ];
}
