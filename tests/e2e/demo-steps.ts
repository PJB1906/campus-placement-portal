// Shared e2e steps: start a demo and create roles through the real onboarding forms.
// All names are synthetic.
import { expect, type Page } from "@playwright/test";

export async function startDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

export async function createOfficer(page: Page, college = "Sunrise College") {
  const section = page.getByRole("region", { name: "Placement officer" });
  await section.getByLabel("Your display name").fill("Test Officer");
  await section.getByLabel("College name").fill(college);
  await section.getByLabel("City").fill("Pune");
  await section.getByRole("button", { name: "Create officer role" }).click();
  await expect(page).toHaveURL(/\/officer$/);
}

export async function createStudent(page: Page) {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Student" });
  await section.getByLabel("Your display name").fill("Test Student");
  await section.getByRole("button", { name: "Create student role" }).click();
  await expect(page).toHaveURL(/\/student$/);
}

/** Posts a job through the real form; ends on the new job's page (or on the form, if refused). */
export async function postJob(
  page: Page,
  {
    title = "Graduate Engineer",
    minPackage = "600000",
    maxPackage = "900000",
    minCgpa = "7",
    branch = "Computer Science",
  } = {},
) {
  await page.goto("/recruiter");
  await page.getByRole("link", { name: "Post a job" }).click();
  await expect(page).toHaveURL(/\/recruiter\/jobs\/new$/);
  await page.getByLabel("Job title").fill(title);
  await page.getByLabel("Description").fill("Build and test backend services with a small team.");
  await page.getByLabel("Location").fill("Pune");
  await page.getByLabel("Minimum package").fill(minPackage);
  await page.getByLabel("Maximum package").fill(maxPackage);
  await page.getByLabel("Minimum CGPA").fill(minCgpa);
  await page.getByLabel(branch).check();
  await page.getByRole("button", { name: "Post job" }).click();
}

/** Switches to a role the visitor already holds. */
export async function switchTo(page: Page, role: "officer" | "recruiter" | "student") {
  await page.goto("/onboarding");
  await page.getByRole("button", { name: `Act as ${role}` }).click();
  await expect(page).toHaveURL(new RegExp(`/${role}$`));
}

/** On a job's page: requests a drive at the visitor's college. */
export async function requestDrive(page: Page, college = "Sunrise College, Pune") {
  const drives = page.getByRole("region", { name: "Drives" });
  await drives.getByLabel(college).check();
  await drives.getByRole("button", { name: "Request drive" }).click();
  await expect(drives.getByTestId("drive-list")).toContainText(`${college}: Requested`);
}

export async function createRecruiter(page: Page) {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Recruiter" });
  await section.getByLabel("Your display name").fill("Test Recruiter");
  await section.getByLabel("Company name").fill("Example Labs");
  await section.getByRole("button", { name: "Create recruiter role" }).click();
  await expect(page).toHaveURL(/\/recruiter$/);
}
