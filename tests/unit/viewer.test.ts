// Turning verified Supabase JWT claims into the app's idea of "who is viewing".
import { describe, expect, it } from "vitest";
import { viewerFromClaims } from "@/lib/auth/viewer";

const ID = "3f2b9c3e-1a2b-4c5d-8e9f-0a1b2c3d4e5f";

describe("viewerFromClaims", () => {
  it("returns the user id and whether the session is anonymous", () => {
    expect(viewerFromClaims({ sub: ID, is_anonymous: true, role: "authenticated" })).toEqual({
      authUserId: ID,
      isAnonymous: true,
    });
    expect(viewerFromClaims({ sub: ID, is_anonymous: false })).toEqual({ authUserId: ID, isAnonymous: false });
  });

  it("treats a missing is_anonymous claim as not anonymous", () => {
    expect(viewerFromClaims({ sub: ID })).toEqual({ authUserId: ID, isAnonymous: false });
  });

  it.each([
    ["no claims", null],
    ["no subject", { is_anonymous: true }],
    ["a subject that is not a UUID", { sub: "user-1" }],
    ["a non-boolean is_anonymous", { sub: ID, is_anonymous: "yes" }],
    ["something that is not an object", "token"],
  ])("returns null for %s", (_label, claims) => {
    expect(viewerFromClaims(claims)).toBeNull();
  });

  it("never copies other claims, such as email, into the viewer", () => {
    const viewer = viewerFromClaims({ sub: ID, email: "someone@example.test", phone: "9000000001" });
    expect(Object.keys(viewer ?? {})).toEqual(["authUserId", "isAnonymous"]);
  });
});
