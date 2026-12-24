// The officer's placement report and CSV export (PR 6.1), against the local Supabase stack. All
// steps go through the real forms, and the reconciliation checks must still pass once an offer has been
// accepted. All names are synthetic.
import { readFile } from "node:fs/promises";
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

function joiningDate(): string {
  return new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
}

test("an accepted offer shows in the officer's report and its CSV, and the records still agree", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page, "8");
  await createRecruiter(page);
  await postJob(page, { title: "Graduate Engineer" });
  await requestDrive(page);
  const jobPage = page.url();
  await approveAsOfficer(page, "Graduate Engineer");

  // Before any offer: one student, none placed.
  await switchTo(page, "officer");
  await page.getByRole("link", { name: "Reports" }).click();
  await expect(page).toHaveURL(/\/officer\/reports$/);
  const summary = page.getByRole("region", { name: "Placement rate" });
  await expect(summary).toContainText("0 of 1 student placed (0%)");
  await expect(page.getByRole("region", { name: "Packages by branch" })).toContainText("No accepted offers yet.");

  // The student applies, gets an offer and accepts it.
  await switchTo(page, "student");
  await applyTo(page, "Graduate Engineer");
  await switchTo(page, "recruiter");
  await page.goto(jobPage);
  const applicant = page.getByRole("region", { name: "Applicants" }).getByRole("listitem");
  await applicant.getByRole("button", { name: "Shortlist" }).click();
  await expect(applicant.getByTestId("application-status")).toHaveText("Shortlisted");
  await applicant.getByRole("button", { name: "Mark as interviewed" }).click();
  await expect(applicant.getByTestId("application-status")).toHaveText("Interviewed");
  await applicant.getByLabel("Offered package").fill("750000");
  await applicant.getByLabel("Joining date").fill(joiningDate());
  await applicant.getByRole("button", { name: "Make offer" }).click();
  await expect(applicant.getByTestId("application-status")).toHaveText("Offered");
  await switchTo(page, "student");
  await page.getByRole("link", { name: "Your applications" }).click();
  const card = page.getByRole("region", { name: "Your applications" }).getByRole("listitem").filter({
    hasText: "Graduate Engineer",
  });
  await card.getByLabel("Yes, accept this offer. You can't change your answer or apply to more drives.").check();
  await card.getByRole("button", { name: /^Accept offer/ }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Accepted");

  // The officer's report counts it.
  await switchTo(page, "officer");
  await page.getByRole("link", { name: "Reports" }).click();
  await expect(summary).toContainText("1 of 1 student placed (100%)");
  const byCompany = page.getByRole("region", { name: "Packages by company" });
  await expect(byCompany).toContainText("Example Labs");
  await expect(byCompany).toContainText("Median ₹7,50,000");

  // The CSV holds the same figures.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download as CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("placement-report.csv");
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv).toContain("Company,Example Labs,,,,1,750000,750000,750000,750000");

  // Every reconciliation check still passes on records that now include an accepted offer.
  await page.getByRole("link", { name: "Back to your college" }).click();
  await page.getByRole("link", { name: "Reconciliation" }).click();
  await expect(page).toHaveURL(/\/officer\/reconciliation$/);
  await expect(page.getByTestId("reconciliation-result")).toHaveText(
    "All 8 checks passed: your records agree with each other.",
  );
});
