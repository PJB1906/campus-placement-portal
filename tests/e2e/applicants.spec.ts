// Applicants, stage changes and offers (PR 3.2), against the local Supabase stack. The drive approval
// is written by a fixture until Phase 5 adds its screen; the student applies through the real form
// (PR 4.2). All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import { approveDrive } from "./db-fixtures";
import {
  applyTo,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  postJob,
  startDemo,
  switchTo,
} from "./demo-steps";

/** A world with all three roles, a job with an approved drive and one applicant; ends on the job page. */
async function jobWithApplicant(page: Page) {
  await startDemo(page);
  await createOfficer(page);
  await createStudent(page);
  await createRecruiter(page);
  await postJob(page);
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  const drives = page.getByRole("region", { name: "Drives" });
  await expect(drives).toContainText("No drives requested yet.");
  await drives.getByLabel("Sunrise College, Pune").check();
  await drives.getByRole("button", { name: "Request drive" }).click();
  await expect(drives.getByTestId("drive-list")).toHaveText("Sunrise College, Pune: Requested");

  const jobId = page.url().split("/").pop()!;
  await approveDrive(jobId);
  await switchTo(page, "student");
  await fillProfile(page);
  await applyTo(page, "Graduate Engineer");
  await switchTo(page, "recruiter");
  await page.goto(`/recruiter/jobs/${jobId}`);
  const applicants = page.getByRole("region", { name: "Applicants" });
  const card = applicants.getByRole("listitem").filter({ hasText: "Test Student" });
  await expect(card.getByTestId("application-status")).toHaveText("Applied");
  return card;
}

/** A date about two months ahead, as the date input expects it. */
function joiningDate(): string {
  return new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
}

test("a recruiter shortlists an applicant, interviews them and makes an offer", async ({ page }) => {
  const card = await jobWithApplicant(page);

  await card.getByRole("button", { name: "Shortlist" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Shortlisted");
  await card.getByRole("button", { name: "Mark as interviewed" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Interviewed");

  // A package outside the job's range is explained, and what was typed stays.
  await card.getByLabel("Offered package").fill("500000");
  await card.getByLabel("Joining date").fill(joiningDate());
  await card.getByRole("button", { name: "Make offer" }).click();
  await expect(
    card.getByRole("alert").filter({ hasText: "The package must be between ₹6,00,000 and ₹9,00,000 a year" }),
  ).toBeVisible();
  await expect(card.getByLabel("Offered package")).toHaveValue("500000");

  await card.getByLabel("Offered package").fill("750000");
  await card.getByRole("button", { name: "Make offer" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Offered");
  await expect(card).toContainText("Offer: ₹7,50,000 a year");
  await expect(card).toContainText("Waiting for the student");
  // No further recruiter steps after an offer.
  await expect(card.getByRole("button")).toHaveCount(0);
});

test("a recruiter rejects an applicant only after confirming", async ({ page }) => {
  const card = await jobWithApplicant(page);
  const reject = card.getByRole("button", { name: "Reject" });
  const confirm = card.getByLabel("Yes, reject this applicant");
  await reject.click();
  // The browser blocks the submit until the confirmation box is ticked (the server checks it too).
  expect(await confirm.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await expect(card.getByTestId("application-status")).toHaveText("Applied");
  await confirm.check();
  await reject.click();
  await expect(card.getByTestId("application-status")).toHaveText("Rejected");
  await expect(card.getByRole("button")).toHaveCount(0);
});
