import { describe, expect, it } from "vitest";
import { needsSignIn } from "@/lib/auth/routes";

describe("needsSignIn", () => {
  it("covers the account page and anything under it", () => {
    expect(needsSignIn("/account")).toBe(true);
    expect(needsSignIn("/account/settings")).toBe(true);
  });

  it("leaves public pages and look-alike paths alone", () => {
    expect(needsSignIn("/")).toBe(false);
    expect(needsSignIn("/accounts")).toBe(false);
    expect(needsSignIn("/account-help")).toBe(false);
  });
});
