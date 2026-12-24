// Student profile and the eligible-drives list (PR 4.1, D18), against the local Supabase stack. The
// officer approves drives (PR 5.1) and applying goes through the real forms (PR 4.2). All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  open,
  postJob,
  requestDrive,
  switchTo,
} from "./demo-steps";

/** Posts a job, requests a drive at the visitor's college and approves it; returns the job id. */
async function approvedDrive(page: Page, job: Parameters<typeof postJob>[1]): Promise<string> {
  await postJob(page, job);
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  await requestDrive(page);
  const jobId = page.url().split("/").pop()!;
  await approveAsOfficer(page, job?.title ?? "Graduate Engineer");
  return jobId;
}

test.beforeEach(async ({ page }) => {
  await createOfficer(page);
  await createStudent(page);
  await createRecruiter(page);
  await approvedDrive(page, { title: "Graduate Engineer" });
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
  // What the recruiter wrote about the job, before the student decides to apply.
  await open(list, "Job description");
  await expect(list.getByText("Build and test backend services with a small team.")).toBeVisible();

  // Filters live in the address bar.
  const filters = page.getByRole("search", { name: "Filter drives" });
  await filters.getByLabel("Job title").fill("trainee");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/\/student\/drives\?.*title=trainee/);
  await expect(list).toContainText("No drives match your filters.");
  await filters.getByLabel("Job title").fill("engineer");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  // Also what was typed but never sent.
  await filters.getByLabel("Job title").fill("analyst");
  await filters.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/student\/drives$/);
  await expect(filters.getByLabel("Job title")).toHaveValue("");
});

test("a student below a job's minimum CGPA is told what the other drives need", async ({ page }) => {
  await fillProfile(page, "6.5");
  await page.goto("/student/drives");
  const list = page.getByRole("region", { name: "Drives you can apply to" });
  await expect(list).toContainText("No drives you can apply to yet.");
  await expect(list).toContainText("2 more drives at your college need a higher CGPA or another branch.");

  // The overview says so too, instead of sending them to a recruiter whose drives are open already.
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByTestId("next-step").filter({ visible: true })).toHaveText(
    "2 open drives need a higher CGPA or another branch.",
  );
});

test("after applying, branch and CGPA are fixed but the rest of the profile can still be saved", async ({ page }) => {
  await fillProfile(page, "8");
  await applyTo(page, "Graduate Engineer");
  await page.goto("/student/settings");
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
