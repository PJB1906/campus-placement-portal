// The role logins (src/app/actions/login.ts, D25): a first login, a later one, logging out and ending the demo.
// The request plumbing and the database functions are replaced; tests/integration covers the real ones.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DomainError, type ActionState } from "@/lib/auth/action-core";

const COLLEGE = "33333333-3333-4333-8333-333333333333";
const current = vi.hoisted(() => ({
  viewer: null as { authUserId: string } | null,
  openAccount: vi.fn(),
  loadActor: vi.fn(),
  createOfficer: vi.fn(),
  createRecruiter: vi.fn(),
  createStudent: vi.fn(),
  setRole: vi.fn(),
  clearRole: vi.fn(),
  signOut: vi.fn(),
  refresh: vi.fn(),
  leaveMessage: vi.fn(),
}));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => current.viewer }));
vi.mock("@/lib/auth/demo-account", () => ({ openDemoAccount: current.openAccount }));
vi.mock("@/lib/auth/actor", () => ({ setActiveRole: current.setRole, clearActiveRole: current.clearRole }));
vi.mock("@/lib/db", () => ({ getPrisma: () => "the database" }));
vi.mock("@/lib/demo/world", () => ({
  loadActor: current.loadActor,
  createOfficer: current.createOfficer,
  createRecruiter: current.createRecruiter,
  createStudent: current.createStudent,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { signOut: current.signOut } }),
}));
vi.mock("@/lib/logger", () => ({ createLogger: () => ({ warn: () => {} }) }));
vi.mock("@/lib/messages-next", () => ({ leaveMessage: current.leaveMessage }));
vi.mock("next/cache", () => ({ refresh: current.refresh }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const { endDemo, firstOfficerLogin, firstRecruiterLogin, firstStudentLogin, logIn, logOut } =
  await import("@/app/actions/login");

const IDLE: ActionState = { status: "idle" };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

/** Runs an action and returns its answer, or the address it sends the visitor to. */
async function run(action: Promise<ActionState | void>): Promise<ActionState | string | void> {
  try {
    return await action;
  } catch (err) {
    if (err instanceof Error && "to" in err) return err.to as string;
    throw err;
  }
}

beforeEach(() => {
  current.viewer = null;
  for (const mock of Object.values(current)) if (typeof mock === "function") mock.mockReset();
  current.openAccount.mockResolvedValue({ ok: true, authUserId: "visitor" });
  current.signOut.mockResolvedValue({ error: null });
});

const OFFICER_FORM = { fullName: " Test Officer ", collegeName: "Sunrise College", city: "Pune", captcha: "token" };

describe("a first login", () => {
  it("creates the officer in the visitor's demo and opens the officer area", async () => {
    expect(await run(firstOfficerLogin(IDLE, form(OFFICER_FORM)))).toBe("/officer");
    expect(current.openAccount).toHaveBeenCalledWith("token");
    expect(current.createOfficer).toHaveBeenCalledWith("the database", "visitor", {
      fullName: "Test Officer",
      collegeName: "Sunrise College",
      city: "Pune",
    });
    expect(current.setRole).toHaveBeenCalledWith("OFFICER");
  });

  it("creates the recruiter and opens the recruiter area", async () => {
    const fields = { fullName: "Test Recruiter", companyName: "Example Labs", industry: "" };
    expect(await run(firstRecruiterLogin(IDLE, form(fields)))).toBe("/recruiter");
    expect(current.createRecruiter.mock.calls[0]!.slice(1)).toEqual([
      "visitor",
      { fullName: "Test Recruiter", companyName: "Example Labs", industry: undefined },
    ]);
    expect(current.setRole).toHaveBeenCalledWith("RECRUITER");
  });

  it("explains a typing mistake before an account is opened, so it costs neither a demo nor the check", async () => {
    const answer = await run(firstOfficerLogin(IDLE, form({ ...OFFICER_FORM, collegeName: "<b>" })));
    expect(answer).toMatchObject({ status: "error", fieldErrors: { collegeName: [expect.any(String)] } });
    expect(current.openAccount).not.toHaveBeenCalled();
    expect(current.createOfficer).not.toHaveBeenCalled();
  });

  it("shows why no account could be opened, and creates nothing", async () => {
    current.openAccount.mockResolvedValue({ ok: false, problem: "Try later." });
    expect(await run(firstOfficerLogin(IDLE, form(OFFICER_FORM)))).toEqual({ status: "error", message: "Try later." });
    // The page may be older than the end of the visitor's demo, and then it has no browser check to try again.
    expect(current.refresh).toHaveBeenCalledTimes(1);
    expect(current.createOfficer).not.toHaveBeenCalled();
    expect(current.setRole).not.toHaveBeenCalled();
  });

  it("logs nobody in when the role can't be created", async () => {
    current.createOfficer.mockRejectedValue(new DomainError("That is the name of a real college."));
    expect(await run(firstOfficerLogin(IDLE, form(OFFICER_FORM)))).toEqual({
      status: "error",
      message: "That is the name of a real college.",
    });
    expect(current.setRole).not.toHaveBeenCalled();
  });

  it("creates a student only in a demo that exists: a student needs a college from it", async () => {
    const fields = form({ fullName: "Test Student", collegeId: COLLEGE });
    expect(await run(firstStudentLogin(IDLE, fields))).toBe("/login/student");
    expect(current.openAccount).not.toHaveBeenCalled();
    expect(current.createStudent).not.toHaveBeenCalled();

    current.viewer = { authUserId: "visitor" };
    expect(await run(firstStudentLogin(IDLE, fields))).toBe("/student");
    expect(current.createStudent.mock.calls[0]!.slice(1)).toEqual([
      "visitor",
      { fullName: "Test Student", collegeId: COLLEGE },
    ]);
    expect(current.setRole).toHaveBeenCalledWith("STUDENT");
  });
});

describe("a later login", () => {
  it("opens the area of a role the visitor has", async () => {
    current.viewer = { authUserId: "visitor" };
    current.loadActor.mockResolvedValue({ role: "RECRUITER" });
    expect(await run(logIn(form({ role: "RECRUITER" })))).toBe("/recruiter");
    expect(current.loadActor).toHaveBeenCalledWith("the database", "visitor", "RECRUITER");
    expect(current.setRole).toHaveBeenCalledWith("RECRUITER");
  });

  it.each([
    ["a role the visitor doesn't have", { authUserId: "visitor" }, { role: "OFFICER" }, "/login/officer"],
    ["a visitor without a demo", null, { role: "STUDENT" }, "/login/student"],
    ["a role that doesn't exist", { authUserId: "visitor" }, { role: "ADMIN" }, "/login"],
    ["no role at all", { authUserId: "visitor" }, {}, "/login"],
  ])("sends %s to a login page, logged in to nothing", async (_who, viewer, fields, target) => {
    current.viewer = viewer;
    current.loadActor.mockResolvedValue(null);
    expect(await run(logIn(form(fields as Record<string, string>)))).toBe(target);
    expect(current.setRole).not.toHaveBeenCalled();
  });
});

describe("logging out", () => {
  it("leaves the role and keeps the demo", async () => {
    expect(await run(logOut())).toBe("/login");
    expect(current.clearRole).toHaveBeenCalledTimes(1);
    expect(current.leaveMessage).toHaveBeenCalledExactlyOnceWith("loggedOut");
    expect(current.signOut).not.toHaveBeenCalled();
  });
});

describe("ending the demo", () => {
  it("needs the visitor's confirmation", async () => {
    expect(await run(endDemo(IDLE, form({})))).toMatchObject({
      status: "error",
      fieldErrors: { confirm: [expect.any(String)] },
    });
    expect(current.signOut).not.toHaveBeenCalled();
    expect(current.clearRole).not.toHaveBeenCalled();
  });

  it("closes the account and forgets the role", async () => {
    expect(await run(endDemo(IDLE, form({ confirm: "on" })))).toBe("/");
    expect(current.signOut).toHaveBeenCalledTimes(1);
    expect(current.clearRole).toHaveBeenCalledTimes(1);
    expect(current.leaveMessage).toHaveBeenCalledExactlyOnceWith("ended");
  });

  it("says so when it didn't work, instead of looking as if it had", async () => {
    current.signOut.mockResolvedValue({ error: { code: "unexpected_failure", status: 500 } });
    expect(await run(endDemo(IDLE, form({ confirm: "on" })))).toMatchObject({ status: "error" });
    expect(current.clearRole).not.toHaveBeenCalled();
    expect(current.leaveMessage).not.toHaveBeenCalled();
  });
});
