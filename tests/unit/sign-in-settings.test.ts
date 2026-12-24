// What the live Supabase project's answers say about its sign-in settings (npm run check:sign-in, PR 9.2).
import { describe, expect, it } from "vitest";
import { judgeSignIn } from "../../scripts/lib/sign-in-settings";

const READY = { external: { anonymous_users: true, email: false, phone: false } };
const ENFORCED = { status: 400, body: { error_code: "captcha_failed" } };
const failing = (settings: unknown, answer: { status: number; body: unknown }) =>
  judgeSignIn(settings, answer)
    .filter((r) => r.problem !== null)
    .map((r) => r.name);

describe("judgeSignIn", () => {
  it("passes when the CAPTCHA is enforced and only anonymous sign-ins are on", () => {
    expect(failing(READY, ENFORCED)).toEqual([]);
  });

  it("reads the error code in the newer form too", () => {
    expect(failing(READY, { status: 400, body: { code: "captcha_failed" } })).toEqual([]);
  });

  it("passes before anonymous sign-ins are on: the CAPTCHA is turned on first", () => {
    expect(failing({ external: { anonymous_users: false, email: false } }, ENFORCED)).toEqual([]);
  });

  it.each([
    ["a made-up token opened an account", { status: 200, body: { user: {} } }],
    ["Supabase got as far as the next setting", { status: 422, body: { error_code: "anonymous_provider_disabled" } }],
    ["Supabase had some other trouble", { status: 500, body: null }],
  ])("doesn't call the CAPTCHA enforced when %s", (_what, answer) => {
    expect(failing(READY, answer)).toEqual(["CAPTCHA"]);
  });

  it.each(["email", "phone", "google"])("finds that %s sign-ins are on", (way) => {
    expect(failing({ external: { anonymous_users: true, [way]: true } }, ENFORCED)).toEqual(["other ways to sign in"]);
  });

  it("doesn't pass settings it can't read", () => {
    expect(failing({ message: "Invalid API key" }, ENFORCED)).toEqual(["other ways to sign in"]);
  });
});
