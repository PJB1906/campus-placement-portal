// Applying, the student's status view and withdrawing (PR 4.2, D18), against the local Supabase
// stack. Drive approval is the officer's step (Phase 5), so a fixture approves the drive until then.
// All names are synthetic.
import { expect, test } from "@playwright/test";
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

test("a student applies, follows the recruiter's moves and then withdraws", async ({ page }) => {
  await applyTo(page, "Graduate Engineer");
  // Matched by title: each card holds its own history list, whose items are list items too.
  const card = page
    .getByRole("region", { name: "Your applications" })
    .getByRole("listitem")
    .filter({ hasText: "Graduate Engineer" });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Example Labs");

  // The drive leaves the list of drives to apply to.
  await page.getByRole("link", { name: "Find drives" }).click();
  await expect(page.getByRole("region", { name: "Drives you can apply to" })).toContainText(
    "No drives you can apply to yet.",
  );

  // The recruiter shortlists; the student sees it.
  await switchTo(page, "recruiter");
  await page.goto(`/recruiter/jobs/${jobId}`);
  const applicant = page.getByRole("region", { name: "Applicants" }).getByRole("listitem");
  await applicant.getByRole("button", { name: "Shortlist" }).click();
  await expect(applicant.getByTestId("application-status")).toHaveText("Shortlisted");
  await switchTo(page, "student");
  await page.getByRole("link", { name: "Your applications" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Shortlisted");
  await expect(card.getByRole("list", { name: "History" }).getByRole("listitem")).toHaveText([
    /^Applied/,
    /^Shortlisted/,
  ]);

  // Withdrawing can't be undone, so the box must be ticked (the server checks it too), and the box
  // says the drive can't be applied to again (D18).
  const withdraw = card.getByRole("button", { name: "Withdraw from Graduate Engineer at Example Labs" });
  const confirm = card.getByLabel("Yes, withdraw this application. You can't apply to this drive again.");
  await withdraw.click();
  expect(await confirm.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await confirm.check();
  await withdraw.click();
  await expect(card.getByTestId("application-status")).toHaveText("Withdrawn");
  await expect(card.getByRole("button")).toHaveCount(0);

  // The recruiter sees the withdrawal and has nothing left to do.
  await switchTo(page, "recruiter");
  await page.goto(`/recruiter/jobs/${jobId}`);
  await expect(applicant.getByTestId("application-status")).toHaveText("Withdrawn");
  await expect(applicant.getByRole("button")).toHaveCount(0);
});

test("a student with no applications is pointed to the drives", async ({ page }) => {
  await page.getByRole("link", { name: "Your applications" }).click();
  await expect(page).toHaveURL(/\/student\/applications$/);
  const list = page.getByRole("region", { name: "Your applications" });
  await expect(list).toContainText("You haven't applied to any drives yet.");
  await list.getByRole("link", { name: "Find drives" }).click();
  await expect(page).toHaveURL(/\/student\/drives$/);
});
