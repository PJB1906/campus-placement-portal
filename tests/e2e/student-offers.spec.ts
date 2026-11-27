// Accepting and declining an offer (PR 4.3, D18), against the local Supabase stack. The first test is
// Phase 4's "done when": a student applies, is shortlisted, receives an offer and accepts it. Drive
// approval is the officer's step (Phase 5), so a fixture approves the drive until then. All names are
// synthetic.
import { expect, test, type Page } from "@playwright/test";
import { approveDrive } from "./db-fixtures";
import {
  applyTo,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  postJob,
  requestDrive,
  startDemo,
  switchTo,
} from "./demo-steps";

let jobId = "";

function joiningDate(): string {
  return new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
}

test.beforeEach(async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createStudent(page);
  await createRecruiter(page);
  await postJob(page, { title: "Graduate Engineer" });
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  await requestDrive(page);
  jobId = page.url().split("/").pop()!;
  await approveDrive(jobId);
  await switchTo(page, "student");
  await fillProfile(page, "8");
});

/** The student applies; the recruiter shortlists, interviews and makes an offer; back to the student. */
async function applyAndReceiveOffer(page: Page) {
  await applyTo(page, "Graduate Engineer");

  await switchTo(page, "recruiter");
  await page.goto(`/recruiter/jobs/${jobId}`);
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
  // Matched by title: each card holds its own history list, whose items are list items too.
  const card = page
    .getByRole("region", { name: "Your applications" })
    .getByRole("listitem")
    .filter({ hasText: "Graduate Engineer" });
  await expect(card.getByTestId("application-status")).toHaveText("Offered");
  await expect(card).toContainText("Offer: ₹7,50,000 a year");
  await expect(card.getByTestId("offer-status")).toHaveText("Waiting for your answer");
  return { card, applicant };
}

test("a student applies, is shortlisted, receives an offer and accepts it", async ({ page }) => {
  const { card, applicant } = await applyAndReceiveOffer(page);

  // Accepting can't be undone, so the box must be ticked (the server checks it too).
  const accept = card.getByRole("button", { name: "Accept offer for Graduate Engineer at Example Labs" });
  const confirm = card.getByLabel("Yes, accept this offer. You can't change your answer or apply to more drives.");
  await accept.click();
  expect(await confirm.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await confirm.check();
  await accept.click();
  await expect(card.getByTestId("application-status")).toHaveText("Accepted");
  await expect(card.getByTestId("offer-status")).toHaveText("You accepted");
  await expect(card.getByRole("button")).toHaveCount(0);
  await expect(card.getByRole("list", { name: "History" }).getByRole("listitem")).toHaveText([
    /^Applied/,
    /^Shortlisted/,
    /^Interviewed/,
    /^Offered/,
    /^Accepted/,
  ]);

  // Placed: the drives page says so instead of listing drives (D18).
  await page.getByRole("link", { name: "Find drives" }).click();
  await expect(page.getByRole("region", { name: "Drives you can apply to" })).toContainText(
    "You have accepted an offer, so you can't apply to more drives.",
  );

  // The recruiter sees the answer.
  await switchTo(page, "recruiter");
  await page.goto(`/recruiter/jobs/${jobId}`);
  await expect(applicant.getByTestId("application-status")).toHaveText("Accepted");
  await expect(applicant).toContainText("Accepted by the student");
});

test("a student declines an offer only after confirming", async ({ page }) => {
  const { card, applicant } = await applyAndReceiveOffer(page);

  const decline = card.getByRole("button", { name: "Decline offer for Graduate Engineer at Example Labs" });
  const confirm = card.getByLabel("Yes, decline this offer. You can't change your answer.");
  await decline.click();
  expect(await confirm.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await confirm.check();
  await decline.click();
  await expect(card.getByTestId("application-status")).toHaveText("Declined");
  await expect(card.getByTestId("offer-status")).toHaveText("You declined");
  await expect(card.getByRole("button")).toHaveCount(0);

  await switchTo(page, "recruiter");
  await page.goto(`/recruiter/jobs/${jobId}`);
  await expect(applicant.getByTestId("application-status")).toHaveText("Declined");
  await expect(applicant).toContainText("Declined by the student");
});
