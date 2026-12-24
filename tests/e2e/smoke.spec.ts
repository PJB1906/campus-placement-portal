import { expect, test } from "@playwright/test";
import { checkLive, liveAddress, SECURITY_HEADERS } from "../../scripts/lib/live-checks";

test("home page loads and says it is a demo with no real users", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Campus Placement Portal" })).toBeVisible();
  await expect(page.getByText("Portfolio demo. No real users.")).toBeVisible();
});

test("the check of the live site finds nothing wrong with this build", async ({ baseURL }) => {
  // The e2e database holds one made-up institute with three figures (scripts/e2e-db.ts).
  const results = await checkLive(liveAddress(baseURL!), 3);
  expect(results.filter((r) => r.problem !== null)).toEqual([]);
});

test("every kind of response carries the security headers", async ({ request }) => {
  // A page, a page with data, a page that doesn't exist, and a redirect away from a closed page.
  for (const [path, status] of [
    ["/", 200],
    ["/benchmarks", 200],
    ["/does-not-exist", 404],
    ["/officer", 307],
  ] as const) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(status);
    expect(response.headers(), path).toMatchObject(SECURITY_HEADERS);
    expect(response.headers()["x-powered-by"], path).toBeUndefined();
  }
});
