// The wrapper every role-gated server action goes through: signed in, allowed, valid input, then run.
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DomainError, executeAction, type Actor } from "@/lib/auth/action-core";

const officer: Actor = {
  profileId: "11111111-1111-4111-8111-111111111111",
  authUserId: "22222222-2222-4222-8222-222222222222",
  role: "OFFICER",
  fullName: "Test Officer",
  collegeId: "33333333-3333-4333-8333-333333333333",
  companyId: null,
};
const student: Actor = { ...officer, role: "STUDENT" };
const schema = z.object({ city: z.string().trim().min(2) });

describe("executeAction", () => {
  it("runs the handler with the actor and the parsed input", async () => {
    const handler = vi.fn(async () => ({ status: "ok" as const, message: "Saved." }));
    const result = await executeAction({
      name: "college.update",
      schema,
      raw: { city: "  Pune ", extra: "ignored" },
      actor: officer,
      handler,
    });
    expect(result).toEqual({ status: "ok", message: "Saved." });
    expect(handler).toHaveBeenCalledWith(officer, { city: "Pune" });
  });

  it("refuses a signed-out visitor without running the handler", async () => {
    const handler = vi.fn();
    const result = await executeAction({ name: "college.update", schema, raw: { city: "Pune" }, actor: null, handler });
    expect(result.status).toBe("error");
    expect(handler).not.toHaveBeenCalled();
  });

  it("refuses a role that may not run the action, before looking at the input", async () => {
    const handler = vi.fn();
    const result = await executeAction({ name: "college.update", schema, raw: {}, actor: student, handler });
    expect(result).toEqual({ status: "error", message: "Your current role can't do that." });
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns field errors for invalid input without running the handler", async () => {
    const handler = vi.fn();
    const result = await executeAction({ name: "college.update", schema, raw: { city: "x" }, actor: officer, handler });
    expect(result.status).toBe("error");
    expect(result.status === "error" && result.fieldErrors?.city?.length).toBeGreaterThan(0);
    expect(handler).not.toHaveBeenCalled();
  });

  it("shows a DomainError's message and rethrows anything else", async () => {
    const failing = async (): Promise<never> => {
      throw new DomainError("That name is already used in your demo.");
    };
    await expect(
      executeAction({ name: "college.update", schema, raw: { city: "Pune" }, actor: officer, handler: failing }),
    ).resolves.toEqual({ status: "error", message: "That name is already used in your demo." });

    const crashing = async (): Promise<never> => {
      throw new Error("database down");
    };
    await expect(
      executeAction({ name: "college.update", schema, raw: { city: "Pune" }, actor: officer, handler: crashing }),
    ).rejects.toThrow("database down");
  });
});
