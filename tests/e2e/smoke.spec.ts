import { expect, test } from "@playwright/test";
import { checkLive, liveAddress, SECURITY_HEADERS } from "../../scripts/lib/live-checks";

test("home page loads and says it is a demo with no real users", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /^From a posted job to an accepted offer/ })).toBeVisible();
  await expect(page.getByText("Portfolio demo. No real users.")).toBeVisible();
});

test("the check of the live site finds nothing wrong with this build", async ({ baseURL }) => {
  // The e2e database holds two made-up institutes with four figures between them (scripts/e2e-db.ts).
  const results = await checkLive(liveAddress(baseURL!), 4);
  expect(results.filter((r) => r.problem !== null)).toEqual([]);
});

test("pages, redirects, files and other answers carry the security headers", async ({ request }) => {
  const asIs = { maxRedirects: 0 };
  const script = /\/_next\/static\/[^"]+\.js/.exec(await (await request.get("/")).text())?.[0];
  expect(script, "the home page loads a script").toBeDefined();
  const answers = [
    ["a page", 200, await request.get("/", asIs)],
    ["a page with data", 200, await request.get("/benchmarks", asIs)],
    ["a page that doesn't exist", 404, await request.get("/does-not-exist", asIs)],
    ["a redirect away from a closed page", 307, await request.get("/officer", asIs)],
    ["the site's icon", 200, await request.get("/favicon.ico", asIs)],
    ["a script file", 200, await request.get(script!, asIs)],
    // Refused as a page view, because it says no site it comes from; the answer is the same either way.
    ["an answer without a page", 204, await request.post("/usage/page-view", { data: {} })],
  ] as const;
  for (const [what, status, response] of answers) {
    expect(response.status(), what).toBe(status);
    expect(response.headers(), what).toMatchObject(SECURITY_HEADERS);
    expect(response.headers()["x-powered-by"], what).toBeUndefined();
  }
});
