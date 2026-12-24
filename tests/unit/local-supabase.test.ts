// The e2e tests and `npm run dev:local` write to the database this returns, so it must never be a remote one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { localSupabaseEnv } from "../e2e/local-supabase";

const LOCAL = { url: "http://127.0.0.1:54321", databaseUrl: "postgresql://u@127.0.0.1:54322/postgres" };

function use({ url, databaseUrl }: typeof LOCAL) {
  vi.stubEnv("E2E_SUPABASE_URL", url);
  vi.stubEnv("E2E_SUPABASE_PUBLISHABLE_KEY", "made-up");
  vi.stubEnv("E2E_DATABASE_URL", databaseUrl);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the local Supabase settings", () => {
  it("accepts a local stack", () => {
    use(LOCAL);
    expect(localSupabaseEnv()).toEqual({ ...LOCAL, publishableKey: "made-up" });
  });

  it.each([
    ["a remote project", { ...LOCAL, url: "https://project.example.test" }],
    ["a remote database", { ...LOCAL, databaseUrl: "postgresql://u@db.example.test:5432/postgres" }],
    [
      "a local-looking database address that leads elsewhere",
      { ...LOCAL, databaseUrl: `${LOCAL.databaseUrl}?host=db.example.test` },
    ],
  ])("refuses %s", (_name, values) => {
    use(values);
    expect(() => localSupabaseEnv()).toThrow("must use a local Supabase stack");
  });
});
