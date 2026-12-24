// The officer's usage dashboard (PR 7.2), against the local Supabase stack. Other tests record events
// at the same time and the counts cover the whole site, so only things that always hold are checked.
// All names are synthetic.
import { expect, test } from "@playwright/test";
import { createOfficer, createRecruiter, createStudent, startDemo } from "./demo-steps";

test("an officer sees the last 30 days of site usage, and what the counts do and don't cover", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await page.getByRole("link", { name: "Usage", exact: true }).click();
  await expect(page).toHaveURL(/\/officer\/usage$/);
  await expect(page.getByRole("heading", { name: "Usage", level: 1 })).toBeVisible();

  const about = page.getByRole("region", { name: "About these counts" });
  await expect(about).toContainText("whole site");
  await expect(about).toContainText("not just your demo world");
  await expect(about).toContainText("one-way hash of a random visit cookie");
  await expect(about).toContainText("Anyone can send page views");
  await expect(about).toContainText("India");

  // The visit itself and the pages before it are recorded after each response, so wait for the first.
  const total = page.getByTestId("usage-total");
  await expect(total).toContainText("in the last 30 days");
  await expect(async () => {
    await page.reload();
    expect(Number.parseInt((await total.textContent()) ?? "0", 10)).toBeGreaterThan(0);
  }).toPass({ timeout: 20_000 });

  await expect(page.getByRole("region", { name: "Events per day" }).getByRole("listitem")).toHaveCount(30);
  await expect(page.getByRole("region", { name: "Events per role" }).getByRole("listitem")).toHaveCount(4);
  const routes = await page.getByRole("region", { name: "Top routes" }).getByRole("listitem").allTextContents();
  expect(routes.length).toBeGreaterThan(0);
  expect(routes.length).toBeLessThanOrEqual(10);
  // Each is shown as a pattern, such as /recruiter/jobs/[id]. That a real address is never stored in the first
  // place is checked in usage.spec.ts: one with an id in it would be seen too rarely to reach this list.
  for (const route of routes) expect(route).toMatch(/^(other|\/|(\/([a-z]+|\[id\]))+): \d+ events?$/);
});

test("only an officer can open the usage page; the server turns every other role away", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createRecruiter(page);
  await createStudent(page);
  // The student role was created last, so it is the active one.
  const asStudent = await page.request.get("/officer/usage", { maxRedirects: 0 });
  expect(asStudent.status()).toBe(307);
  expect(new URL(asStudent.headers().location ?? "", "http://x").pathname).toBe("/student");

  await page.goto("/onboarding");
  await page.getByRole("region", { name: "Recruiter" }).getByRole("button", { name: "Act as recruiter" }).click();
  await expect(page).toHaveURL(/\/recruiter$/);
  const asRecruiter = await page.request.get("/officer/usage", { maxRedirects: 0 });
  expect(asRecruiter.status()).toBe(307);
  expect(new URL(asRecruiter.headers().location ?? "", "http://x").pathname).toBe("/recruiter");
});

test("a visitor with no login is sent to the start page, not shown the usage page", async ({ page }) => {
  const response = await page.request.get("/officer/usage", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(new URL(response.headers().location ?? "", "http://x").pathname).toBe("/");
});
