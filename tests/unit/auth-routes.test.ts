// Which pages need a session or a role, and where the proxy sends visitors who lack them.
import { describe, expect, it } from "vitest";
import { accessFor, redirectFor, ROLE_HOME } from "@/lib/auth/routes";

describe("accessFor", () => {
  it("leaves public pages and look-alike paths open", () => {
    for (const path of ["/", "/accounts", "/account-help", "/students", "/officers", "/onboardingx"]) {
      expect(accessFor(path)).toEqual({ kind: "public" });
    }
  });

  it("needs a session for the account and onboarding pages", () => {
    expect(accessFor("/account")).toEqual({ kind: "signed-in" });
    expect(accessFor("/account/x")).toEqual({ kind: "signed-in" });
    expect(accessFor("/onboarding")).toEqual({ kind: "signed-in" });
  });

  it("needs the matching role for each role area", () => {
    expect(accessFor("/student")).toEqual({ kind: "role", role: "STUDENT" });
    expect(accessFor("/recruiter/jobs")).toEqual({ kind: "role", role: "RECRUITER" });
    expect(accessFor("/officer")).toEqual({ kind: "role", role: "OFFICER" });
  });
});

describe("redirectFor", () => {
  it("lets anyone see public pages", () => {
    expect(redirectFor({ kind: "public" }, { signedIn: false, activeRole: null })).toBeNull();
  });

  it("sends signed-out visitors home", () => {
    expect(redirectFor({ kind: "signed-in" }, { signedIn: false, activeRole: null })).toBe("/");
    expect(redirectFor({ kind: "role", role: "OFFICER" }, { signedIn: false, activeRole: "OFFICER" })).toBe("/");
  });

  it("sends a visitor with no active role to onboarding", () => {
    expect(redirectFor({ kind: "role", role: "STUDENT" }, { signedIn: true, activeRole: null })).toBe("/onboarding");
  });

  it("sends a visitor acting in another role to their own area", () => {
    expect(redirectFor({ kind: "role", role: "OFFICER" }, { signedIn: true, activeRole: "STUDENT" })).toBe("/student");
    expect(redirectFor({ kind: "role", role: "STUDENT" }, { signedIn: true, activeRole: "RECRUITER" })).toBe(
      "/recruiter",
    );
  });

  it("lets the matching role in", () => {
    expect(redirectFor({ kind: "role", role: "OFFICER" }, { signedIn: true, activeRole: "OFFICER" })).toBeNull();
    expect(redirectFor({ kind: "signed-in" }, { signedIn: true, activeRole: null })).toBeNull();
  });

  it("maps every role to its area", () => {
    expect(ROLE_HOME).toEqual({ STUDENT: "/student", RECRUITER: "/recruiter", OFFICER: "/officer" });
  });
});
