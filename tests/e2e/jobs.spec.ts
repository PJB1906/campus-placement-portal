// Recruiter jobs and drive requests (PR 3.1), against the local Supabase stack. Phase 3's "Done when":
// a recruiter posts a job and requests a drive. All names are synthetic.
import { expect, test } from "@playwright/test";
import { confirmStep, createOfficer, createRecruiter, open, postJob } from "./demo-steps";

test("a recruiter posts a job and requests a drive", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);

  await postJob(page);
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Graduate Engineer" })).toBeVisible();
  const drives = page.getByRole("region", { name: "Drives" });
  await expect(drives).toContainText("No drives requested yet.");

  await drives.getByLabel("Sunrise College, Pune").check();
  await drives.getByRole("button", { name: "Request drive" }).click();
  // The form goes away once every college has an open request; the drive list is the feedback.
  await expect(drives.getByTestId("drive-list")).toHaveText("Sunrise College, Pune: Requested");
  await expect(drives).toContainText("Every college in your demo already has an open request.");
  // A job with a drive request can no longer be deleted, only edited.
  const manage = page.getByRole("region", { name: "Manage this job" });
  await expect(manage.getByText("Delete job")).toHaveCount(0);
  await open(manage, "Edit job");
  await manage.getByLabel("Job title").fill("Graduate Engineer, Platform");
  await manage.getByRole("button", { name: "Save job" }).click();
  await expect(manage.getByRole("status")).toHaveText("Job saved.");
  await expect(page.getByRole("heading", { level: 1, name: "Graduate Engineer, Platform" })).toBeVisible();

  await page.getByRole("link", { name: "Back to your jobs" }).click();
  await expect(page.getByRole("region", { name: "Your jobs" })).toContainText("Sunrise College: Requested");
});

test("bad job input is explained and nothing is posted", async ({ page }) => {
  await createRecruiter(page);
  await postJob(page, { minPackage: "900000", maxPackage: "600000" });
  await expect(page).toHaveURL(/\/recruiter\/jobs\/new$/);
  await expect(
    page.getByRole("alert").filter({ hasText: "Maximum package: The maximum package must be at least the minimum." }),
  ).toBeVisible();
  // What the recruiter typed is still there to correct.
  await expect(page.getByLabel("Job title")).toHaveValue("Graduate Engineer");
  await expect(page.getByLabel("Maximum package")).toHaveValue("600000");
  await page.goto("/recruiter");
  await expect(page.getByRole("region", { name: "Your jobs" })).toContainText("No jobs yet.");
});

test("a job without drives can be deleted, and a recruiter without a college is told how to get one", async ({
  page,
}) => {
  await createRecruiter(page);
  await postJob(page, { title: "Short-lived Role" });
  await expect(page.getByRole("region", { name: "Drives" })).toContainText("Create one as a placement officer first");

  // Deleting can't be undone, so a window asks first.
  const manage = page.getByRole("region", { name: "Manage this job" });
  await manage.getByRole("button", { name: "Delete job" }).click();
  const window = manage.getByRole("alertdialog", { name: "Delete Short-lived Role?" });
  await expect(window).toHaveAccessibleDescription("This can't be undone.");
  await window.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Short-lived Role" })).toBeVisible();
  await confirmStep(manage, "Delete job", "Delete job");
  await expect(page).toHaveURL(/\/recruiter$/);
  await expect(page.getByRole("region", { name: "Your jobs" })).toContainText("No jobs yet.");
});

test("another visitor can't open a recruiter's job", async ({ browser }) => {
  const first = await browser.newContext();
  const a = await first.newPage();
  await createRecruiter(a);
  await postJob(a, { title: "Private Role" });
  await expect(a).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  const jobUrl = a.url();
  await first.close();

  const second = await browser.newContext();
  const b = await second.newPage();
  await createRecruiter(b);
  await b.goto(jobUrl);
  await expect(b.getByText(/could not be found/i)).toBeVisible();
  await expect(b.getByText("Private Role")).toHaveCount(0);
  await second.close();
});
