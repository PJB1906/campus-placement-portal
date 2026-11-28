// Shared e2e steps: start a demo and create roles through the real onboarding forms.
// All names are synthetic.
import { expect, type Page } from "@playwright/test";

export async function startDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

export async function createOfficer(page: Page, college = "Sunrise College", fullName = "Test Officer") {
  const section = page.getByRole("region", { name: "Placement officer" });
  await section.getByLabel("Your display name").fill(fullName);
  await section.getByLabel("College name").fill(college);
  await section.getByLabel("City").fill("Pune");
  await section.getByRole("button", { name: "Create officer role" }).click();
  await expect(page).toHaveURL(/\/officer$/);
}

export async function createStudent(page: Page, fullName = "Test Student") {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Student" });
  await section.getByLabel("Your display name").fill(fullName);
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

export async function createRecruiter(page: Page, fullName = "Test Recruiter", company = "Example Labs") {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Recruiter" });
  await section.getByLabel("Your display name").fill(fullName);
  await section.getByLabel("Company name").fill(company);
  await section.getByRole("button", { name: "Create recruiter role" }).click();
  await expect(page).toHaveURL(/\/recruiter$/);
}

/** A graduation year inside the profile form's range whatever today is: next year. */
export const GRAD_YEAR = String(new Date().getUTCFullYear() + 1);

/** As the student: fills in and saves the profile (Computer Science, the given CGPA). */
export async function fillProfile(page: Page, cgpa = "8") {
  await page.goto("/student");
  const profile = page.getByRole("region", { name: "Your profile" });
  await profile.getByLabel("Branch").selectOption({ label: "Computer Science" });
  await profile.getByLabel("Graduation year").selectOption(GRAD_YEAR);
  await profile.getByLabel("CGPA", { exact: true }).fill(cgpa);
  await profile.getByLabel("Skills").fill("Python, SQL");
  await profile.getByRole("button", { name: "Save profile" }).click();
  await expect(profile.getByRole("status")).toHaveText("Profile saved.");
}

/** As the student: applies to the drive with this job title; ends on "Your applications". */
export async function applyTo(page: Page, title: string) {
  await page.goto("/student/drives");
  const drive = page.getByRole("region", { name: "Drives you can apply to" }).getByRole("listitem").filter({
    hasText: title,
  });
  await drive.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/\/student\/applications$/);
  const card = page.getByRole("region", { name: "Your applications" }).getByRole("listitem").filter({
    hasText: title,
  });
  await expect(card.getByTestId("application-status")).toHaveText("Applied");
}

/** The card of a job's drive on the officer's drive requests page. */
export function officerDriveCard(page: Page, title: string) {
  return page.getByRole("region", { name: "Drive requests" }).getByRole("listitem").filter({ hasText: title });
}

/** As the officer, approves the requested drive of the job titled `title`, then goes back to the recruiter. */
export async function approveAsOfficer(page: Page, title: string) {
  await switchTo(page, "officer");
  await page.getByRole("link", { name: "Drive requests" }).click();
  await expect(page).toHaveURL(/\/officer\/drives$/);
  const card = officerDriveCard(page, title);
  await card.getByRole("button", { name: `Approve ${title}` }).click();
  await expect(card.getByTestId("drive-status")).toHaveText("Approved");
  await switchTo(page, "recruiter");
}
