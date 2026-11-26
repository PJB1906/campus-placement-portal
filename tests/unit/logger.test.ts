import { afterEach, describe, expect, it, vi } from "vitest";
import { createLogger, redact } from "@/lib/logger";

// All values below are made up: example.test emails, a placeholder name and 90000 0000x numbers.

describe("redact", () => {
  it("masks email addresses inside strings", () => {
    expect(redact("contact student.one@example.test now")).toBe("contact [email] now");
  });

  it("masks Indian phone number formats", () => {
    for (const phone of ["+91 90000 00001", "+91-9000000001", "09000000001", "9000000001", "90000 00001"]) {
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
      fullName: "Test Student One",
      email: "student.one@example.test",
      profile: { phone: "9000000001", full_name: "Test Student One", password: "x", token: "y" },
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
    const err = new Error("no profile for student.one@example.test");
    const loop: Record<string, unknown> = { note: "ok" };
    loop.self = loop;
    expect(redact(["9000000001", err, loop])).toEqual([
      "[phone]",
      { name: "Error", message: "no profile for [email]" },
      { note: "ok", self: "[circular]" },
    ]);
  });

  it("masks credentials inside connection strings and URLs", () => {
    expect(redact("connect postgresql://app_user:p%40ss:w0rd!@db.local:5432/app failed")).toBe(
      "connect postgresql://[credentials]@db.local:5432/app failed",
    );
    expect(redact("https://token123@host.local/x")).toBe("https://[credentials]@host.local/x");
  });

  it("replaces values under identity, address and secret keys", () => {
    const keys = [
      "username",
      "user_name",
      "dob",
      "dateOfBirth",
      "address",
      "rollNo",
      "roll_number",
      "connectionString",
      "databaseUrl",
      "key",
      "privateKey",
      "set-cookie",
      "session",
    ];
    const input = Object.fromEntries(keys.map((k) => [k, "value"]));
    expect(redact(input)).toEqual(Object.fromEntries(keys.map((k) => [k, "[redacted]"])));
  });

  it("redacts keys that contain or end in a sensitive word", () => {
    const input = { studentName: "x", passwordHash: "x", recruiterEmail: "x", resetToken: "x", homeAddress: "x" };
    for (const v of Object.values(redact(input) as Record<string, unknown>)) expect(v).toBe("[redacted]");
  });

  it("masks credentials in a local database URL without a dotted host", () => {
    expect(redact("postgresql://postgres:hunter2@localhost:5432/db")).toBe(
      "postgresql://[credentials]@localhost:5432/db",
    );
  });

  it("masks 3-3-4 grouped and unseparated +91 numbers, but not numbers starting 0-5", () => {
    expect(redact("call +91 900 000 0001 or +919000000001")).toBe("call [phone] or [phone]");
    expect(redact("ref 5000000001")).toBe("ref 5000000001");
  });

  it("turns BigInt, Date, Map and Set into loggable values", () => {
    const at = new Date("2026-01-02T03:04:05.000Z");
    expect(redact({ n: 10n, at, m: new Map([["email", "x"]]), s: new Set(["a"]) })).toEqual({
      n: "10",
      at: "2026-01-02T03:04:05.000Z",
      m: { email: "[redacted]" },
      s: ["a"],
    });
  });

  it("logs an object seen twice (not a cycle) in full both times", () => {
    const shared = { role: "STUDENT" };
    expect(redact({ a: shared, b: shared })).toEqual({ a: { role: "STUDENT" }, b: { role: "STUDENT" } });
  });

  it("does not mutate its input", () => {
    const input = { email: "student.one@example.test" };
    redact(input);
    expect(input.email).toBe("student.one@example.test");
  });
});

describe("createLogger", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes one JSON line with message and context fully redacted", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    const log = createLogger("test");
    log.info("signup by student.one@example.test", { user: { email: "student.one@example.test", role: "STUDENT" } });

    expect(spy).toHaveBeenCalledTimes(1);
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).not.toContain("student.one");
    expect(JSON.parse(line)).toMatchObject({
      level: "info",
      scope: "test",
      msg: "signup by [email]",
      ctx: { user: { email: "[redacted]", role: "STUDENT" } },
    });
  });

  it("never throws, even when the context cannot be serialised", () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    const bad = {
      toJSON: () => {
        throw new Error("boom");
      },
    };
    expect(() => createLogger("test").info("m", { n: 10n, bad })).not.toThrow();
    expect(JSON.parse(String(spy.mock.calls[0]?.[0]))).toMatchObject({ level: "info", scope: "test" });
  });

  it("routes error level to console.error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    createLogger("test").error("failed for 9000000001");
    expect(JSON.parse(String(spy.mock.calls[0]?.[0]))).toMatchObject({ level: "error", msg: "failed for [phone]" });
  });
});
