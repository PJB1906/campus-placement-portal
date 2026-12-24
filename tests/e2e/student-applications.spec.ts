// Applying, the student's status view and withdrawing (PR 4.2, D18), against the local Supabase
// stack. The officer approves the drive through the real form (PR 5.1).
// All names are synthetic.
import { expect, test } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  confirmStep,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  officerDriveCard,
  open,
  postJob,
  requestDrive,
  soon,
  switchTo,
} from "./demo-steps";

let jobId = "";

test.beforeEach(async ({ page }) => {
  await createOfficer(page);
  await createStudent(page);
  await createRecruiter(page);
  await postJob(page, { title: "Graduate Engineer" });
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  await requestDrive(page);
  jobId = page.url().split("/").pop()!;
  await approveAsOfficer(page, "Graduate Engineer");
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

  // The officer sets the drive's date after the student applied; the application shows it.
  await expect(card).not.toContainText("Drive on");
  await switchTo(page, "officer");
  await page.goto("/officer/drives");
  const drive = officerDriveCard(page, "Graduate Engineer");
  await open(drive, "Set a drive date");
  await drive.getByLabel("Drive date").fill(soon());
  await drive.getByRole("button", { name: "Save date for Graduate Engineer at Example Labs" }).click();
  await expect(drive.getByRole("status").filter({ hasText: "Drive date saved." })).toBeVisible();
  await switchTo(page, "student");
  await page.getByRole("link", { name: "Your applications" }).click();
  await expect(card).toContainText("Drive on");

  // Withdrawing can't be undone, so a window asks first, and says the drive can't be applied to again (D18).
  const withdraw = "Withdraw from Graduate Engineer at Example Labs";
  await card.getByRole("button", { name: withdraw }).click();
  const window = card.getByRole("alertdialog", { name: `${withdraw}?` });
  await expect(window).toHaveAccessibleDescription("You can't apply to this drive again.");
  await window.getByRole("button", { name: "Cancel" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Shortlisted");
  await confirmStep(card, withdraw, "Withdraw");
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
