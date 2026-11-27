// The public Benchmarks page (PR 6.3), against the local Supabase stack. The e2e database holds no
// NIRF figures or cohort (only migrations are applied), so this checks the page is public, explains
// how figures are checked, and says plainly when nothing is loaded. The figures themselves are
// covered by tests/integration/benchmarks-view.test.ts.
import { expect, test } from "@playwright/test";

test("anyone can open the Benchmarks page from the home page, without signing in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Benchmarks/ }).click();
  await expect(page).toHaveURL(/\/benchmarks$/);
  await expect(page.getByRole("heading", { level: 1, name: "Benchmarks" })).toBeVisible();

  const how = page.getByRole("region", { name: "How these figures were checked" });
  await expect(how).toContainText("extracted twice, independently, from the institute's published NIRF data");
  await expect(how).toContainText("not yet been checked against the sources by a person");

  await expect(page.getByRole("region", { name: "NIRF placement figures" })).toContainText(
    "No benchmark figures are loaded in this database.",
  );
  await expect(page.getByRole("region", { name: "Anonymised dataset cohort" })).toContainText(
    "The dataset cohort is not loaded in this database.",
  );
});
