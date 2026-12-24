// Page views (Phase 7, PR 7.1), against the local Supabase stack. The proxy gives each browser its own
// random usage cookie; each page reports itself once shown, and is stored under the cookie's hash as a
// route pattern only.
// All names are synthetic.
import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";
import { localSupabaseEnv } from "./local-supabase";
import { createOfficer, createRecruiter, postJob, openLogin } from "./demo-steps";

async function rowsFor(hash: string): Promise<{ event_name: string; role: string | null; route: string }[]> {
  const client = new Client({ connectionString: localSupabaseEnv().databaseUrl });
  await client.connect();
  try {
    const { rows } = await client.query(
      "select event_name, role, route, session_hash from usage_event where session_hash = $1 order by at",
      [hash],
    );
    return rows;
  } finally {
    await client.end();
  }
}

test("page loads are recorded under the cookie's hash, as route patterns, with no personal data", async ({
  page,
  context,
}) => {
  await openLogin(page);
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page, { title: "Usage Engineer" });
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  const jobId = page.url().split("/").pop()!;
  await page.reload();

  const cookie = (await context.cookies()).find((c) => c.name === "cpp_usage");
  expect(cookie).toBeDefined();
  expect(cookie!.httpOnly).toBe(true);
  expect(cookie!.sameSite).toBe("Lax");
  // About one day from now.
  const hoursLeft = (cookie!.expires * 1000 - Date.now()) / 3_600_000;
  expect(hoursLeft).toBeGreaterThan(23);
  expect(hoursLeft).toBeLessThanOrEqual(24);

  const hash = createHash("sha256").update(cookie!.value).digest("hex");
  // Written after each response is sent, so wait for the last one.
  await expect
    .poll(async () => (await rowsFor(hash)).some((r) => r.route === "/recruiter/jobs/[id]"), { timeout: 15_000 })
    .toBe(true);

  const rows = await rowsFor(hash);
  expect(rows.every((r) => r.event_name === "page_view")).toBe(true);
  const routes = new Set(rows.map((r) => r.route));
  // The officer area was only ever opened by the login itself, which is a redirect and not a page load.
  for (const route of [
    "/",
    "/login",
    "/login/officer",
    "/officer",
    "/recruiter",
    "/recruiter/jobs/new",
    "/recruiter/jobs/[id]",
  ]) {
    expect(routes, route).toContain(route);
  }
  // The job page was loaded as a recruiter.
  expect(rows.find((r) => r.route === "/recruiter/jobs/[id]")?.role).toBe("RECRUITER");

  const stored = JSON.stringify(rows);
  for (const text of [jobId, cookie!.value, "Test Officer", "Test Recruiter", "Sunrise College", "Example Labs", "@"]) {
    expect(stored, text).not.toContain(text);
  }
});

test("a page-view report from another site, or without a usage cookie, is ignored", async ({ page, context }) => {
  await page.goto("/benchmarks");
  const cookie = (await context.cookies()).find((c) => c.name === "cpp_usage")!;
  const hash = createHash("sha256").update(cookie.value).digest("hex");
  await expect.poll(async () => (await rowsFor(hash)).length, { timeout: 15_000 }).toBe(1);

  const origin = new URL(page.url()).origin;
  // Leave the page: it loads links in the background, and without the cookie such a request would be given a new
  // one, which could replace the one put back below.
  await page.goto("about:blank");
  const report = { data: { path: "/student" } };
  const other = await page.request.post("/usage/page-view", {
    ...report,
    headers: { origin: "https://elsewhere.example.test" },
  });
  expect(other.status()).toBe(204);
  await context.clearCookies({ name: "cpp_usage" });
  // Same site, so only the missing cookie can refuse it.
  const noCookie = await page.request.post("/usage/page-view", { ...report, headers: { origin } });
  expect(noCookie.status()).toBe(204);

  // The proxy gave the cookie-less request a fresh cookie, but the report itself had none.
  const fresh = (await context.cookies()).find((c) => c.name === "cpp_usage")!;
  expect(fresh.value).not.toBe(cookie.value);

  // Last, a report that is fine, from the first session. Once it is stored, the two sent before it have
  // had their chance too, and neither is under this session or the fresh one. That a report without a
  // cookie isn't stored under some other session is checked in tests/integration/usage.test.ts.
  await context.addCookies([cookie]);
  const fine = await page.request.post("/usage/page-view", { data: { path: "/account" }, headers: { origin } });
  expect(fine.status()).toBe(204);
  await expect
    .poll(async () => (await rowsFor(hash)).map((r) => r.route), { timeout: 15_000 })
    .toEqual(["/benchmarks", "/account"]);
  expect(await rowsFor(createHash("sha256").update(fresh.value).digest("hex"))).toEqual([]);
});

test("a same-site report is recorded, with the role only if the visitor holds it", async ({ page, context }) => {
  await createRecruiter(page);
  const cookie = (await context.cookies()).find((c) => c.name === "cpp_usage")!;
  const hash = createHash("sha256").update(cookie.value).digest("hex");
  const origin = new URL(page.url()).origin;
  const send = () => page.request.post("/usage/page-view", { data: { path: "/benchmarks" }, headers: { origin } });

  // This visitor holds no officer role, so a hand-set role cookie is not believed.
  await context.addCookies([{ name: "demo_role", value: "OFFICER", url: origin }]);
  expect((await send()).status()).toBe(204);
  await context.addCookies([{ name: "demo_role", value: "RECRUITER", url: origin }]);
  expect((await send()).status()).toBe(204);

  await expect
    .poll(
      async () =>
        (await rowsFor(hash))
          .filter((r) => r.route === "/benchmarks")
          .map((r) => r.role ?? "none")
          .sort(),
      {
        timeout: 15_000,
      },
    )
    // The two writes may land in either order.
    .toEqual(["RECRUITER", "none"]);
});
