// "Try the demo" (src/app/actions/auth.ts) with and without Cloudflare's check (Phase 9, PR 9.2). Only the
// request plumbing is replaced: who is viewing, the Supabase client, redirects and the logger.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const current = vi.hoisted(() => ({
  viewer: null as unknown,
  signIn: vi.fn(),
  clearRole: vi.fn(),
  logged: [] as unknown[],
}));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => current.viewer }));
vi.mock("@/lib/auth/actor", () => ({ clearActiveRole: current.clearRole }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { signInAnonymously: current.signIn } }),
}));
vi.mock("@/lib/logger", () => ({ createLogger: () => ({ warn: (...args: unknown[]) => current.logged.push(args) }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const { startDemo } = await import("@/app/actions/auth");

/** Sends the form and returns where the visitor ends up. */
async function send(captcha?: string | Blob): Promise<string> {
  const data = new FormData();
  if (captcha !== undefined) data.set("captcha", captcha);
  try {
    await startDemo(data);
  } catch (err) {
    return (err as { to: string }).to;
  }
  throw new Error("startDemo ended without sending the visitor anywhere");
}

beforeEach(() => {
  current.viewer = null;
  current.signIn.mockReset().mockResolvedValue({ error: null });
  current.clearRole.mockReset();
  current.logged = [];
});
afterEach(() => vi.unstubAllEnvs());

describe("where no site key is set (a developer's computer, CI)", () => {
  beforeEach(() => vi.stubEnv("TURNSTILE_SITE_KEY", ""));

  it("starts a demo without a check, whatever the form says", async () => {
    expect(await send()).toBe("/onboarding");
    expect(await send("not asked for")).toBe("/onboarding");
    expect(current.signIn.mock.calls).toEqual([[], []]);
  });
});

describe("where a site key is set (the live site)", () => {
  beforeEach(() => vi.stubEnv("TURNSTILE_SITE_KEY", "made-up-site-key"));

  it("passes the check's token on to Supabase, which verifies it", async () => {
    expect(await send("made-up-token")).toBe("/onboarding");
    expect(current.signIn.mock.calls).toEqual([[{ options: { captchaToken: "made-up-token" } }]]);
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["longer than any real one", "x".repeat(2049)],
    ["a file", new Blob(["x"])],
  ])("refuses a token that is %s, without asking Supabase", async (_what, token) => {
    expect(await send(token)).toBe("/?error=captcha");
    expect(current.signIn).not.toHaveBeenCalled();
  });

  it("asks for a new check when Supabase refuses the token", async () => {
    current.signIn.mockResolvedValue({ error: { code: "captcha_failed", status: 400 } });
    expect(await send("used-before")).toBe("/?error=captcha");
  });

  it("never writes the token to the log", async () => {
    current.signIn.mockResolvedValue({ error: { code: "captcha_failed", status: 400 } });
    await send("secret-looking-token");
    expect(current.logged).toHaveLength(1);
    expect(JSON.stringify(current.logged)).not.toContain("secret-looking-token");
  });

  it("sends a visitor who already has a demo back to it, without a check or a new account", async () => {
    current.viewer = { authUserId: "made-up", isAnonymous: true };
    expect(await send()).toBe("/onboarding");
    expect(current.signIn).not.toHaveBeenCalled();
    expect(current.clearRole).not.toHaveBeenCalled();
  });
});

describe("when Supabase says no", () => {
  it.each([
    ["over_request_rate_limit", 429, "/?error=busy"],
    ["anonymous_provider_disabled", 422, "/?error=signin"],
    // Supabase wants a check that this copy of the app never showed, so "try the check again" would be no help.
    ["captcha_failed", 400, "/?error=signin"],
    [undefined, undefined, "/?error=signin"],
  ])("answers %s with the message that fits", async (code, status, target) => {
    vi.stubEnv("TURNSTILE_SITE_KEY", "");
    current.signIn.mockResolvedValue({ error: { code, status } });
    expect(await send()).toBe(target);
  });
});
