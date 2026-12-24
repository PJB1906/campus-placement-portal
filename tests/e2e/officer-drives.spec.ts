// The officer's drive requests (PR 5.1), against the local Supabase stack. The first test is Phase 5's
// "done when": an officer approves a drive and it becomes visible to eligible students. All names are
// synthetic.
import { expect, test } from "@playwright/test";
import {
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

test.beforeEach(async ({ page }) => {
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page, "8");
  await createRecruiter(page);
  await postJob(page, { title: "Graduate Engineer", minCgpa: "7" });
  await requestDrive(page);
  await postJob(page, { title: "Research Fellow", minCgpa: "9" });
  await requestDrive(page);
  await switchTo(page, "officer");
  await page.getByRole("link", { name: "Drive requests" }).click();
  await expect(page).toHaveURL(/\/officer\/drives$/);
});

test("an officer approves drives and they become visible to eligible students", async ({ page }) => {
  for (const title of ["Graduate Engineer", "Research Fellow"]) {
    const card = officerDriveCard(page, title);
    await expect(card.getByTestId("drive-status")).toHaveText("Requested");
    await expect(card).toContainText("Approving fixes this job's package range, minimum CGPA and branches.");
    // What the officer decides on.
    await open(card, "Job description");
    await expect(card.getByText("Build and test backend services with a small team.")).toBeVisible();
    await card.getByRole("button", { name: `Approve ${title} at Example Labs` }).click();
    await expect(card.getByTestId("drive-status")).toHaveText("Approved");
  }

  // The student (CGPA 8) sees the drive they are eligible for, and a count of the other.
  await switchTo(page, "student");
  await page.getByRole("link", { name: "Find drives" }).click();
  const list = page.getByRole("region", { name: "Drives you can apply to" });
  await expect(list.getByRole("heading", { name: "Graduate Engineer" })).toBeVisible();
  await expect(list.getByRole("heading", { name: "Research Fellow" })).toHaveCount(0);
  await expect(list).toContainText("1 more drive at your college needs a higher CGPA.");

  // The recruiter sees both approved.
  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  await expect(page.getByRole("region", { name: "Drives" }).getByTestId("drive-list")).toContainText(
    "Sunrise College, Pune: Approved",
  );
});

test("every role is told that a requested drive waits for the officer", async ({ page }) => {
  await switchTo(page, "student");
  await page.getByRole("link", { name: "Find drives" }).click();
  const list = page.getByRole("region", { name: "Drives you can apply to" });
  await expect(list).toContainText("2 drives at your college are waiting for the placement officer's approval.");

  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  const drives = page.getByRole("region", { name: "Drives" });
  await expect(drives).toContainText("Students can't see a requested drive until the college's placement officer");

  await switchTo(page, "officer");
  const next = page.getByRole("region", { name: "Next step" });
  await expect(next).toContainText("2 requests are waiting for your answer.");
  await page.getByRole("link", { name: "Drive requests" }).click();
  await officerDriveCard(page, "Graduate Engineer")
    .getByRole("button", { name: "Approve Graduate Engineer at Example Labs" })
    .click();
  await expect(officerDriveCard(page, "Graduate Engineer").getByTestId("drive-status")).toHaveText("Approved");
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(next).toContainText("1 request is waiting for your answer.");

  // Once approved, the recruiter's note goes away, and the student sees one drive and hears about the other.
  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  await expect(drives.getByTestId("drive-list")).toContainText("Approved");
  await expect(drives).not.toContainText("Students can't see a requested drive");
  await switchTo(page, "student");
  await page.getByRole("link", { name: "Find drives" }).click();
  await expect(list.getByRole("heading", { name: "Graduate Engineer" })).toBeVisible();
  await expect(list).toContainText("1 drive at your college is waiting for the placement officer's approval.");
});

test("an officer rejects a drive request only after confirming", async ({ page }) => {
  const card = officerDriveCard(page, "Graduate Engineer");
  const reject = "Reject Graduate Engineer at Example Labs";
  await card.getByRole("button", { name: reject }).click();
  const window = card.getByRole("alertdialog", { name: `${reject}?` });
  await expect(window).toHaveAccessibleDescription(/the recruiter can send a new one/);
  await window.getByRole("button", { name: "Cancel" }).click();
  await expect(card.getByTestId("drive-status")).toHaveText("Requested");
  await confirmStep(card, reject, "Reject");
  await expect(card.getByTestId("drive-status")).toHaveText("Rejected");
  await expect(card.getByRole("button")).toHaveCount(0);

  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  await expect(page.getByRole("region", { name: "Drives" }).getByTestId("drive-list")).toContainText(
    "Sunrise College, Pune: Rejected",
  );
});

test("an officer dates a drive, then closes it, and students stop seeing it", async ({ page }) => {
  const card = officerDriveCard(page, "Graduate Engineer");
  await card.getByRole("button", { name: "Approve Graduate Engineer at Example Labs" }).click();
  await expect(card.getByTestId("drive-status")).toHaveText("Approved");

  const date = soon();
  await open(card, "Set a drive date");
  await card.getByLabel("Drive date").fill(date);
  await card.getByRole("button", { name: "Save date for Graduate Engineer at Example Labs" }).click();
  // Each form on the card has its own place for messages; the date form's shows this one.
  await expect(card.getByRole("status").filter({ hasText: "Drive date saved." })).toBeVisible();

  await switchTo(page, "student");
  await page.getByRole("link", { name: "Find drives" }).click();
  const list = page.getByRole("region", { name: "Drives you can apply to" });
  await expect(list.getByRole("listitem").filter({ hasText: "Graduate Engineer" })).toContainText("Drive on");
  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  await expect(page.getByRole("region", { name: "Drives" }).getByTestId("drive-list")).toContainText("Drive on");

  await switchTo(page, "officer");
  await page.getByRole("link", { name: "Drive requests" }).click();
  const close = "Close Graduate Engineer at Example Labs";
  await card.getByRole("button", { name: close }).click();
  const window = card.getByRole("alertdialog", { name: `${close}?` });
  await expect(window).toHaveAccessibleDescription(/^Students can't apply any more\. Its applicants carry on\./);
  await window.getByRole("button", { name: "Cancel" }).click();
  await expect(card.getByTestId("drive-status")).toHaveText("Approved");
  await confirmStep(card, close, "Close drive");
  await expect(card.getByTestId("drive-status")).toHaveText("Closed");
  await expect(card.getByRole("button")).toHaveCount(0);

  await switchTo(page, "student");
  await page.getByRole("link", { name: "Find drives" }).click();
  await expect(list).toContainText("No drives you can apply to yet.");
});
