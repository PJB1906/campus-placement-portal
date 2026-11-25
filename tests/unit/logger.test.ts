import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger, redact } from "@/lib/logger";

describe("redact", () => {
  it("masks email addresses inside strings", () => {
    expect(redact("contact asha.k@demo.example.test now")).toBe("contact [email] now");
  });

  it("masks Indian phone number formats", () => {
    for (const phone of ["+91 98765 43210", "+91-9876543210", "09876543210", "9876543210", "98765 43210"]) {
      expect(redact(`call ${phone} today`)).toBe("call [phone] today");
    }
  });

  it("leaves ordinary numbers alone", () => {
    expect(redact("drive 42 has 1500 applicants in 2026")).toBe("drive 42 has 1500 applicants in 2026");
  });

  it("replaces values under sensitive keys, at any depth", () => {
    const user = {
      id: "p_1",
      role: "STUDENT",
      fullName: "Asha Kumar",
      email: "asha@demo.example.test",
      profile: { phone: "9876543210", full_name: "Asha Kumar", password: "x", token: "y" },
    };
    expect(redact(user)).toEqual({
      id: "p_1",
      role: "STUDENT",
      fullName: "[redacted]",
      email: "[redacted]",
      profile: { phone: "[redacted]", full_name: "[redacted]", password: "[redacted]", token: "[redacted]" },
    });
  });

  it("redacts inside arrays and errors, and survives circular references", () => {
    const err = new Error("no profile for asha@demo.example.test");
    const loop: Record<string, unknown> = { note: "ok" };
    loop.self = loop;
    expect(redact(["9876543210", err, loop])).toEqual([
      "[phone]",
      { name: "Error", message: "no profile for [email]" },
      { note: "ok", self: "[circular]" },
    ]);
  });

  it("does not mutate its input", () => {
    const input = { email: "asha@demo.example.test" };
    redact(input);
    expect(input.email).toBe("asha@demo.example.test");
  });
});

describe("createLogger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes one JSON line with message and context fully redacted", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    const log = createLogger("test");
    log.info("signup by asha@demo.example.test", { user: { email: "asha@demo.example.test", role: "STUDENT" } });

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).not.toContain("asha");
    expect(JSON.parse(line)).toMatchObject({
      level: "info",
      scope: "test",
      msg: "signup by [email]",
      ctx: { user: { email: "[redacted]", role: "STUDENT" } },
    });
  });

  it("routes error level to console.error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    createLogger("test").error("failed for 9876543210");
    expect(JSON.parse(String(spy.mock.calls[0]?.[0]))).toMatchObject({ level: "error", msg: "failed for [phone]" });
  });
});
