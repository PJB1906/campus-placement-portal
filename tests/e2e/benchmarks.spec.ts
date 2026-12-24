// The public Benchmarks page (PR 6.3), against the local Supabase stack. The e2e database holds two made-up
// institutes, one that a person checked and one that nobody has, and one made-up cohort (scripts/e2e-db.ts).
// So this checks that the page is public, explains how figures are checked, and shows each figure with a link to
// its source that says it opens in a new tab. How figures are grouped is covered by
// tests/integration/benchmarks-view.test.ts.
import { expect, test } from "@playwright/test";

test("anyone can open the Benchmarks page from the home page, without signing in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /^Benchmarks/ }).click();
  await expect(page).toHaveURL(/\/benchmarks$/);
  await expect(page.getByRole("heading", { level: 1, name: "Benchmarks" })).toBeVisible();

  const how = page.getByRole("region", { name: "How these figures were checked" });
  await expect(how).toContainText("extracted twice, independently, from the institute's published NIRF data");
  await expect(how).toContainText("not yet been checked against the sources by a person");

  // Found by its own heading, so another institute in the database wouldn't matter.
  const figures = page.getByRole("region", { name: "NIRF placement figures" });
  const institute = figures.getByRole("article", { name: "Example Institute of Testing" });
  await expect(institute.getByRole("heading", { level: 3, name: "Example Institute of Testing" })).toBeVisible();
  await expect(institute).toContainText("Graduating year 2023-24");
  for (const figure of ["Graduating 400", "Placed 300", "Median salary ₹12,00,000 a year"]) {
    await expect(institute).toContainText(figure);
  }
  await expect(institute).toContainText("page 3, UG 4-year: placement table");
  // Every figure of this made-up institute is marked as checked by a person, so the page says so.
  await expect(institute).toContainText("Also checked against the sources by a person.");
  // The other one's only figure comes from the extractions alone, and the page says that too.
  const unchecked = figures.getByRole("article", { name: "Example College of Drafts" });
  await expect(unchecked).toContainText("Not yet checked against the sources by a person.");
  await expect(unchecked).not.toContainText("Also checked");
  for (const figure of ["Graduating not published", "Placed 90", "Median salary not published"]) {
    await expect(unchecked).toContainText(figure);
  }

  // The page shows a single cohort, and the made-up one is the only one in the e2e database.
  const cohort = page.getByRole("region", { name: "Anonymised dataset cohort" });
  await expect(cohort).toContainText("so no college is named");
  await expect(cohort).toContainText("1 of 2 records placed (50%); median salary of those placed ₹3,00,000 a year");

  // Both links leave the site, so they say they open a new tab, and the new page can't reach back to this one.
  for (const link of [
    institute.getByRole("link", { name: "NIRF 2026 submission (opens in a new tab)" }),
    cohort.getByRole("link", { name: "Dataset source (opens in a new tab)" }),
  ]) {
    await expect(link).toHaveAttribute("href", "https://example.test/nirf/2026.pdf");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
});
