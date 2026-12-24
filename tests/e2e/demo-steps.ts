// Shared e2e steps: the role logins and the main moves of each role, through the real forms.
// All names are synthetic.
import { expect, type Page } from "@playwright/test";

/** Matches exactly this path: `/officer` alone would also be found at the end of `/login/officer`. */
export function at(path: string): RegExp {
  return new RegExp(`^https?://[^/]+${path}$`);
}

/** Goes from the home page to the login page, as a visitor does. The demo itself starts with the first login. */
export async function startDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("link", { name: "Log in to the demo" }).click();
  await expect(page).toHaveURL(at("/login"));
}

/** A first login as the officer. Like the two below, it creates the role and ends in the role's area. */
export async function createOfficer(page: Page, college = "Sunrise College", fullName = "Test Officer") {
  await page.goto("/login/officer");
  await page.getByLabel("Your display name").fill(fullName);
  await page.getByLabel("College name").fill(college);
  await page.getByLabel("City").fill("Pune");
  await page.getByRole("button", { name: "Log in as officer" }).click();
  await expect(page).toHaveURL(at("/officer"));
}

/** Needs an officer first: the student picks that officer's college. */
export async function createStudent(page: Page, fullName = "Test Student") {
  await page.goto("/login/student");
  await page.getByLabel("Your display name").fill(fullName);
  await page.getByRole("button", { name: "Log in as student" }).click();
  await expect(page).toHaveURL(at("/student"));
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

/** Logs in to a role the visitor already has. */
export async function switchTo(page: Page, role: "officer" | "recruiter" | "student") {
  await page.goto("/login");
  await page.getByRole("button", { name: `Log in as ${role}` }).click();
  await expect(page).toHaveURL(at(`/${role}`));
}

/** On a job's page: requests a drive at the visitor's college. */
export async function requestDrive(page: Page, college = "Sunrise College, Pune") {
  const drives = page.getByRole("region", { name: "Drives" });
  await drives.getByLabel(college).check();
  await drives.getByRole("button", { name: "Request drive" }).click();
  await expect(drives.getByTestId("drive-list")).toContainText(`${college}: Requested`);
}

export async function createRecruiter(page: Page, fullName = "Test Recruiter", company = "Example Labs") {
  await page.goto("/login/recruiter");
  await page.getByLabel("Your display name").fill(fullName);
  await page.getByLabel("Company name").fill(company);
  await page.getByRole("button", { name: "Log in as recruiter" }).click();
  await expect(page).toHaveURL(at("/recruiter"));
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
