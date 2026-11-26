// Anonymous demo sign-in against the local Supabase stack (never the real project).
import { expect, test } from "@playwright/test";

test("a visitor can start a private demo account and sign out again", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();

  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { level: 1, name: "Your demo account" })).toBeVisible();
  await expect(page.getByText("private, anonymous demo account")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Try the demo" })).toBeVisible();
});

test("the account page sends signed-out visitors to the home page", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/$/);
});

test("each visitor gets a separate account", async ({ browser }) => {
  const references: string[] = [];
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Try the demo" }).click();
    await expect(page).toHaveURL(/\/account$/);
    references.push((await page.getByTestId("account-reference").textContent()) ?? "");
    await context.close();
  }
  expect(references[0]).toMatch(/^[0-9a-f]{8}$/);
  expect(references[0]).not.toBe(references[1]);
});

test("a signed-in visitor stays signed in after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your demo account" })).toBeVisible();
});
