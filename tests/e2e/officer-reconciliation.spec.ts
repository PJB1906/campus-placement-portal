// The officer's reconciliation page (PR 6.2), against the local Supabase stack. Records made through
// the real forms pass every check; planted defects are covered by the integration tests (D14, D21).
// All names are synthetic.
import { expect, test } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  postJob,
  requestDrive,
  startDemo,
  switchTo,
} from "./demo-steps";

test("an officer runs the reconciliation checks on their college's records", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page, "8");
  await createRecruiter(page);
  await postJob(page, { title: "Graduate Engineer" });
  await requestDrive(page);
  await approveAsOfficer(page, "Graduate Engineer");
  await switchTo(page, "student");
  await applyTo(page, "Graduate Engineer");

  await switchTo(page, "officer");
  await page.getByRole("link", { name: "Reconciliation" }).click();
  await expect(page).toHaveURL(/\/officer\/reconciliation$/);
  const result = page.getByRole("region", { name: "Result" });
  await expect(result.getByTestId("reconciliation-result")).toHaveText(
    "All 8 checks passed: your records agree with each other.",
  );
  const checks = page.getByRole("region", { name: "What is checked" }).getByRole("listitem");
  await expect(checks).toHaveCount(8);
  await expect(checks.first()).toContainText("Every accepted offer belongs to an accepted application");
});
