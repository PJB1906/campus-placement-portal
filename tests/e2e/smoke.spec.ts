import { expect, test } from "@playwright/test";

test("home page loads and says it is a demo with no real users", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Campus Placement Portal" })).toBeVisible();
  await expect(page.getByText("Portfolio demo. No real users.")).toBeVisible();
});
