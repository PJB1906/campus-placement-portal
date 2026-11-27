// Student profile and the eligible-drives list (PR 4.1, D18), against the local Supabase stack. Drive
// approval is the officer's step (Phase 5), so a fixture approves drives until then. All names are
// synthetic.
import { expect, test, type Page } from "@playwright/test";
import { approveDrive, approveDriveAndApply } from "./db-fixtures";
import {
  createOfficer,
  createRecruiter,
  createStudent,
  postJob,
  requestDrive,
  startDemo,
  switchTo,
} from "./demo-steps";

/** A graduation year inside the form's range whatever today is: next year. */
const YEAR = String(new Date().getUTCFullYear() + 1);

/** Posts a job, requests a drive at the visitor's college and approves it; returns the job id. */
async function approvedDrive(page: Page, job: Parameters<typeof postJob>[1]): Promise<string> {
  await postJob(page, job);
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  await requestDrive(page);
  const jobId = page.url().split("/").pop()!;
  await approveDrive(jobId);
  return jobId;
}

async function fillProfile(page: Page, cgpa: string) {
  await page.goto("/student");
  const profile = page.getByRole("region", { name: "Your profile" });
  await profile.getByLabel("Branch").selectOption({ label: "Computer Science" });
  await profile.getByLabel("Graduation year").selectOption(YEAR);
  await profile.getByLabel("CGPA", { exact: true }).fill(cgpa);
  await profile.getByLabel("Skills").fill("Python, SQL");
  await profile.getByRole("button", { name: "Save profile" }).click();
  await expect(profile.getByRole("status")).toHaveText("Profile saved.");
}

let engineerJobId = "";

test.beforeEach(async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createStudent(page);
  await createRecruiter(page);
  engineerJobId = await approvedDrive(page, { title: "Graduate Engineer" });
  await approvedDrive(page, { title: "Management Trainee", branch: "MBA", minCgpa: "" });
  await switchTo(page, "student");
});

test("a student completes their profile and sees the drives they can apply to", async ({ page }) => {
  await page.getByRole("link", { name: "Find drives" }).click();
  await expect(page).toHaveURL(/\/student\/drives$/);
  const list = page.getByRole("region", { name: "Drives you can apply to" });
  await expect(list).toContainText("Complete your profile to see the drives you can apply to.");

  await fillProfile(page, "8");
  // By link, not a fresh load: the drives page seen before must show the new profile's drives.
  await page.getByRole("link", { name: "Find drives" }).click();
  await expect(page).toHaveURL(/\/student\/drives$/);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByRole("listitem")).toContainText("Graduate Engineer");
  await expect(list.getByRole("listitem")).toContainText("Example Labs");
  await expect(list).toContainText("1 more drive at your college needs another branch.");

  // Filters live in the address bar.
  const filters = page.getByRole("search", { name: "Filter drives" });
  await filters.getByLabel("Job title").fill("trainee");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/\/student\/drives\?.*title=trainee/);
  await expect(list).toContainText("No drives match your filters.");
  await filters.getByLabel("Job title").fill("engineer");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
});

test("a student below a job's minimum CGPA is told what the other drives need", async ({ page }) => {
  await fillProfile(page, "6.5");
  await page.goto("/student/drives");
  const list = page.getByRole("region", { name: "Drives you can apply to" });
  await expect(list).toContainText("No drives you can apply to yet.");
  await expect(list).toContainText("2 more drives at your college need a higher CGPA or another branch.");
});

test("after applying, branch and CGPA are fixed but the rest of the profile can still be saved", async ({ page }) => {
  await fillProfile(page, "8");
  await approveDriveAndApply(engineerJobId); // the student's apply step (PR 4.2)
  await page.reload();
  const profile = page.getByRole("region", { name: "Your profile" });
  await expect(profile).toContainText("Fixed because you have applied to a drive:");
  await expect(profile).toContainText("Branch: Computer Science");
  await expect(profile.getByLabel("Branch")).toHaveCount(0);
  await profile.getByLabel("Skills").fill("Python, SQL, Docker");
  await profile.getByRole("button", { name: "Save profile" }).click();
  await expect(profile.getByRole("status")).toHaveText("Profile saved.");
  await page.reload();
  await expect(profile.getByLabel("Skills")).toHaveValue("Python, SQL, Docker");
});
