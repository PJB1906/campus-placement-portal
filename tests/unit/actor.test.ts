// Which profile a page works with, and where a visitor without the right role is sent (src/lib/auth/actor.ts).
// The proxy sends most of them away first, so this second check would not be missed in a browser test.
// The request plumbing and the database lookup are replaced; tests/integration covers the real lookup.
import { beforeEach, describe, expect, it, vi } from "vitest";

const current = vi.hoisted(() => ({
  viewer: null as { authUserId: string } | null,
  cookie: undefined as string | undefined,
  loadActor: vi.fn(),
}));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => current.viewer }));
vi.mock("@/lib/db", () => ({ getPrisma: () => "the database" }));
vi.mock("@/lib/demo/world", () => ({ loadActor: current.loadActor }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (current.cookie === undefined ? undefined : { value: current.cookie }) }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const { getActor, requireActor } = await import("@/lib/auth/actor");

/** The role of the profile the page gets, or the address it sends the visitor to. */
async function open(role: Parameters<typeof requireActor>[0]): Promise<unknown> {
  try {
    return (await requireActor(role)).role;
  } catch (err) {
    if (err instanceof Error && "to" in err) return err.to;
    throw err;
  }
}

beforeEach(() => {
  current.viewer = { authUserId: "visitor" };
  current.cookie = "OFFICER";
  current.loadActor.mockReset().mockImplementation(async (_db, _id, role) => ({ role }));
});

describe("the acting profile", () => {
  it("is the visitor's own profile in the role the cookie names", async () => {
    expect(await getActor()).toEqual({ role: "OFFICER" });
    expect(current.loadActor).toHaveBeenCalledWith("the database", "visitor", "OFFICER");
  });

  it.each([
    ["nobody is signed in", null, "OFFICER"],
    ["no role is chosen", { authUserId: "visitor" }, undefined],
    ["the cookie names no role", { authUserId: "visitor" }, "ADMIN"],
  ])("is nobody when %s, without a lookup", async (_when, viewer, cookie) => {
    current.viewer = viewer;
    current.cookie = cookie;
    expect(await getActor()).toBeNull();
    expect(current.loadActor).not.toHaveBeenCalled();
  });
});

describe("a page of a role area", () => {
  it("opens for a visitor who acts in that role", async () => {
    expect(await open("OFFICER")).toBe("OFFICER");
  });

  it("sends a visitor who acts in another role to their own area", async () => {
    expect(await open("STUDENT")).toBe("/officer");
    current.cookie = "RECRUITER";
    expect(await open("OFFICER")).toBe("/recruiter");
  });

  it("sends a visitor who isn't logged in to the login of that role", async () => {
    current.viewer = null;
    expect(await open("STUDENT")).toBe("/login/student");
  });

  it("doesn't believe a role cookie for a role that the visitor doesn't have", async () => {
    current.loadActor.mockResolvedValue(null);
    expect(await open("OFFICER")).toBe("/login/officer");
  });
});
