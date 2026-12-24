// Which pages need a session or a role, and where the proxy sends visitors who lack them.
import { describe, expect, it } from "vitest";
import { accessFor, LOGIN, redirectFor, ROLE_HOME, ROLE_LOGIN } from "@/lib/auth/routes";

describe("accessFor", () => {
  it("leaves public pages and look-alike paths open", () => {
    for (const path of ["/", "/accounts", "/account-help", "/students", "/officers", "/loginx"]) {
      expect(accessFor(path)).toEqual({ kind: "public" });
    }
  });

  it("leaves every login page open, so nobody is sent in a circle", () => {
    for (const path of [LOGIN, ...Object.values(ROLE_LOGIN)]) expect(accessFor(path)).toEqual({ kind: "public" });
  });

  it("needs a session for the account page", () => {
    expect(accessFor("/account")).toEqual({ kind: "signed-in" });
    expect(accessFor("/account/x")).toEqual({ kind: "signed-in" });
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

  it("sends a signed-out visitor to the login of the area they asked for", () => {
    const signedOut = { signedIn: false, activeRole: null };
    expect(redirectFor({ kind: "role", role: "STUDENT" }, signedOut)).toBe("/login/student");
    expect(redirectFor({ kind: "role", role: "RECRUITER" }, signedOut)).toBe("/login/recruiter");
    expect(redirectFor({ kind: "role", role: "OFFICER" }, signedOut)).toBe("/login/officer");
    expect(redirectFor({ kind: "signed-in" }, signedOut)).toBe("/login");
  });

  it("doesn't believe a role cookie without a session", () => {
    const leftOver = { signedIn: false, activeRole: "OFFICER" as const };
    expect(redirectFor({ kind: "role", role: "OFFICER" }, leftOver)).toBe("/login/officer");
    expect(redirectFor({ kind: "role", role: "STUDENT" }, leftOver)).toBe("/login/student");
  });

  it("sends a visitor who is logged out of every role to the login of the area", () => {
    const loggedOut = { signedIn: true, activeRole: null };
    expect(redirectFor({ kind: "role", role: "STUDENT" }, loggedOut)).toBe("/login/student");
    expect(redirectFor({ kind: "role", role: "OFFICER" }, loggedOut)).toBe("/login/officer");
  });

  it("sends a visitor logged in to another role to their own area", () => {
    expect(redirectFor({ kind: "role", role: "OFFICER" }, { signedIn: true, activeRole: "STUDENT" })).toBe("/student");
    expect(redirectFor({ kind: "role", role: "STUDENT" }, { signedIn: true, activeRole: "RECRUITER" })).toBe(
      "/recruiter",
    );
  });

  it("lets the matching role in", () => {
    expect(redirectFor({ kind: "role", role: "OFFICER" }, { signedIn: true, activeRole: "OFFICER" })).toBeNull();
    expect(redirectFor({ kind: "signed-in" }, { signedIn: true, activeRole: null })).toBeNull();
  });

  it("maps every role to its area and its login page", () => {
    expect(ROLE_HOME).toEqual({ STUDENT: "/student", RECRUITER: "/recruiter", OFFICER: "/officer" });
    expect(ROLE_LOGIN).toEqual({ STUDENT: "/login/student", RECRUITER: "/login/recruiter", OFFICER: "/login/officer" });
  });
});
