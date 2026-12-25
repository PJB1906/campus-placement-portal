// Shared e2e steps: the role logins and the main moves of each role, through the real forms.
// All names are synthetic.
import { expect, type Locator, type Page } from "@playwright/test";

/** Matches exactly this path: `/officer` alone would also be found at the end of `/login/officer`. */
export function at(path: string): RegExp {
  return new RegExp(`^https?://[^/]+${path}$`);
}

/** Opens a part of a page that stays closed until asked for, such as the form that sets a drive date. */
export async function open(scope: Locator, label: string) {
  await scope.locator("summary").filter({ hasText: label }).click();
}

/** Presses the button of a step that can't be undone, and then the button in the window that asks about it. */
export async function confirmStep(scope: Locator, button: string | RegExp, answer: string) {
  await scope.getByRole("button", { name: button }).click();
  await scope.getByRole("alertdialog").getByRole("button", { name: answer }).click();
}

/** The short message that confirms a step, at the bottom of the page. */
export const message = (page: Page) => page.getByTestId("message");

/** Goes from the home page to the login page, as a visitor does. A demo starts later, with the first login. */
export async function openLogin(page: Page) {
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
  // The menu has a link of the same name.
  await page.getByRole("main").getByRole("link", { name: "Post a job" }).click();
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

/** Opens the menu behind the visitor's sign, if it isn't open, and returns it. */
export async function profileMenu(page: Page): Promise<Locator> {
  const sign = page.getByRole("button", { name: /^Logged in as/ });
  await expect(sign).toBeVisible();
  if ((await sign.getAttribute("aria-expanded")) === "false") await sign.click();
  const menu = page.getByRole("group", { name: "Profile menu" });
  await expect(menu).toBeVisible();
  return menu;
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

/** A date about a month ahead, as a date field expects it. */
export function soon(): string {
  return new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
}

/** As the student: fills in and saves the profile (Computer Science, the given CGPA). */
export async function fillProfile(page: Page, cgpa = "8") {
  await page.goto("/student/settings");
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
