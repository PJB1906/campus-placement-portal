// The account a first login needs (src/lib/auth/demo-account.ts), with and without Cloudflare's check (D24, D25).
// Only the request plumbing is replaced: who is viewing, the Supabase client, the role cookie and the logger.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const NEW_ACCOUNT = "11111111-1111-4111-8111-111111111111";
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

const { openDemoAccount } = await import("@/lib/auth/demo-account");

const TRY_CHECK_AGAIN = { ok: false, problem: expect.stringMatching(/check of your browser didn't go through/) };
const TRY_LATER = { ok: false, problem: expect.stringMatching(/Too many demos were started in the last hour/) };
const TRY_AGAIN = { ok: false, problem: expect.stringMatching(/Could not start a demo account/) };

/** What Supabase answers when it refuses: no user, and an error. */
const refusal = (code: string | undefined, status: number | undefined) => ({
  data: { user: null },
  error: { code, status },
});

beforeEach(() => {
  current.viewer = null;
  current.signIn.mockReset().mockResolvedValue({ data: { user: { id: NEW_ACCOUNT } }, error: null });
  current.clearRole.mockReset();
  current.logged = [];
});
afterEach(() => vi.unstubAllEnvs());

describe("where no site key is set (a developer's computer, CI)", () => {
  beforeEach(() => vi.stubEnv("TURNSTILE_SITE_KEY", ""));

  it("opens an account without a check, whatever the form says", async () => {
    expect(await openDemoAccount(null)).toEqual({ ok: true, authUserId: NEW_ACCOUNT });
    expect(await openDemoAccount("not asked for")).toEqual({ ok: true, authUserId: NEW_ACCOUNT });
    expect(current.signIn.mock.calls).toEqual([[], []]);
  });

  it("forgets a role left over from an earlier demo", async () => {
    await openDemoAccount(null);
    expect(current.clearRole).toHaveBeenCalledTimes(1);
  });
});

describe("where a site key is set (the live site)", () => {
  beforeEach(() => vi.stubEnv("TURNSTILE_SITE_KEY", "made-up-site-key"));

  it("passes the check's token on to Supabase, which verifies it", async () => {
    expect(await openDemoAccount("made-up-token")).toEqual({ ok: true, authUserId: NEW_ACCOUNT });
    expect(current.signIn.mock.calls).toEqual([[{ options: { captchaToken: "made-up-token" } }]]);
  });

  it.each([
    ["missing", null],
    ["empty", ""],
    ["longer than any real one", "x".repeat(2049)],
    ["a file", new Blob(["x"])],
  ])("refuses a token that is %s, without asking Supabase", async (_what, token) => {
    expect(await openDemoAccount(token)).toEqual(TRY_CHECK_AGAIN);
    expect(current.signIn).not.toHaveBeenCalled();
  });

  it("asks for a new check when Supabase refuses the token", async () => {
    current.signIn.mockResolvedValue(refusal("captcha_failed", 400));
    expect(await openDemoAccount("used-before")).toEqual(TRY_CHECK_AGAIN);
  });

  it("never writes the token to the log", async () => {
    current.signIn.mockResolvedValue(refusal("captcha_failed", 400));
    await openDemoAccount("secret-looking-token");
    expect(current.logged).toHaveLength(1);
    expect(JSON.stringify(current.logged)).not.toContain("secret-looking-token");
  });

  it("keeps the account a visitor already has, without a check or a new one", async () => {
    current.viewer = { authUserId: "made-up", isAnonymous: true };
    expect(await openDemoAccount(null)).toEqual({ ok: true, authUserId: "made-up" });
    expect(current.signIn).not.toHaveBeenCalled();
    expect(current.clearRole).not.toHaveBeenCalled();
  });
});

describe("when Supabase says no", () => {
  it.each([
    ["over_request_rate_limit", 429, TRY_LATER],
    ["anonymous_provider_disabled", 422, TRY_AGAIN],
    // Supabase wants a check that this copy of the app never showed, so "try the check again" would be no help.
    ["captcha_failed", 400, TRY_AGAIN],
    [undefined, undefined, TRY_AGAIN],
  ])("answers %s with the message that fits", async (code, status, answer) => {
    vi.stubEnv("TURNSTILE_SITE_KEY", "");
    current.signIn.mockResolvedValue(refusal(code, status));
    expect(await openDemoAccount(null)).toEqual(answer);
  });

  it("takes an answer without a user as a failure too", async () => {
    vi.stubEnv("TURNSTILE_SITE_KEY", "");
    current.signIn.mockResolvedValue({ data: { user: null }, error: null });
    expect(await openDemoAccount(null)).toEqual(TRY_AGAIN);
  });
});
