// Finding the way through the app (D26), against the local Supabase stack: the skip link, the menu of each role, the
// links from a form's problems to its fields, and the "next step" on each role's overview, which alone leads a
// visitor from an empty demo to an accepted offer. All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  at,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  open,
  postJob,
  requestDrive,
  soon,
  switchTo,
} from "./demo-steps";

test("a keyboard user can jump over the menu to the page's own content", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/officer/reports");
  await expect(page.getByRole("link", { name: "Download as CSV" })).toBeVisible();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await expect(skip).toBeFocused();
  // Hidden until it has focus; then it can be seen, with nothing lying over it.
  expect((await skip.boundingBox())!.height).toBeGreaterThan(20);
  const onTop = await skip.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === el;
  });
  expect(onTop).toBe(true);

  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Download as CSV" })).toBeFocused();
});

test("each role's menu leads to all of its pages and marks the one that is open", async ({ page }) => {
  const visit = async (role: string, pages: [link: string, heading: string][]) => {
    const menu = page.getByRole("navigation", { name: `${role} pages` });
    await expect(menu.getByRole("link")).toHaveText(pages.map(([link]) => link));
    // The overview, where a login ends, comes last, so each click goes somewhere new.
    for (const [link, heading] of pages.toReversed()) {
      await menu.getByRole("link", { name: link }).click();
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
      await expect(menu.locator("[aria-current=page]")).toHaveText(link);
    }
  };
  await createOfficer(page);
  await visit("Placement officer", [
    ["Overview", "Placement officer overview"],
    ["Drive requests", "Drive requests"],
    ["Applications", "Applications"],
    ["Reports", "Reports"],
    ["Reconciliation", "Reconciliation"],
    ["Usage", "Usage"],
  ]);
  await createRecruiter(page);
  await visit("Recruiter", [
    ["Overview", "Recruiter overview"],
    ["Post a job", "Post a job"],
  ]);
  // A job's page is not in the menu, so its overview is marked, but not as the open page.
  await postJob(page);
  await expect(page.getByRole("heading", { level: 1, name: "Graduate Engineer" })).toBeVisible();
  await expect(page.getByRole("navigation").locator("[aria-current=true]").filter({ visible: true })).toHaveText(
    "Overview",
  );
  await createStudent(page);
  await visit("Student", [
    ["Overview", "Student overview"],
    ["Find drives", "Find drives"],
    ["Your applications", "Your applications"],
  ]);
});

test("each problem of a refused form leads to its field", async ({ page }) => {
  await createRecruiter(page);
  await postJob(page, { minPackage: "900000", maxPackage: "600000" });
  const main = page.getByRole("main");
  await main.getByRole("alert").getByRole("link", { name: "Maximum package" }).click();
  await expect(main.getByLabel("Maximum package")).toBeFocused();
  // Only focus moved: the browser's Back button still leaves the form.
  await expect(page).toHaveURL(at("/recruiter/jobs/new"));
});

/** Checks what the overview suggests and, where it has a link, follows it. */
async function nextStep(page: Page, title: string, link?: string) {
  const panel = page.getByRole("region", { name: "Next step" });
  await expect(panel.getByRole("heading")).toHaveText(title);
  if (!link) {
    await expect(panel.getByRole("link")).toHaveCount(0);
    return;
  }
  const follow = panel.getByRole("link", { name: link });
  const path = (await follow.getAttribute("href"))!;
  await follow.click();
  // Both pages can have a field of the same name, so wait until the browser has left the overview.
  await expect(page).toHaveURL(at(path));
}

test("the next step on each overview leads from an empty demo to an accepted offer", async ({ page }) => {
  test.setTimeout(120_000);
  const main = page.getByRole("main");
  const overview = () => page.getByRole("link", { name: "Overview" }).click();
  const logIn = (role: string) => main.getByRole("button", { name: `Log in as ${role}` }).click();

  await createOfficer(page);
  await nextStep(page, "No drive is open at your college.", "Log in as recruiter");
  await main.getByLabel("Your display name").fill("Test Recruiter");
  await main.getByLabel("Company name").fill("Example Labs");
  await logIn("recruiter");

  await nextStep(page, "Post your first job.");
  await postJob(page);
  await expect(page.getByRole("heading", { level: 1, name: "Graduate Engineer" })).toBeVisible();
  await overview();
  await nextStep(page, "Your job has no open drive.", "Open the job");
  await requestDrive(page);
  await overview();
  await nextStep(page, "Your drive request is waiting for the college.", "Log in as officer");
  await logIn("officer");

  await nextStep(page, "1 request is waiting for your answer.", "Answer the request");
  await main.getByRole("button", { name: "Approve Graduate Engineer at Example Labs" }).click();
  await expect(main.getByTestId("drive-status")).toHaveText("Approved");
  await overview();
  await nextStep(page, "Your college has an open drive.", "Log in as student");
  await main.getByLabel("Your display name").fill("Test Student");
  await logIn("student");

  await nextStep(page, "Fill in your profile.", "Fill it in");
  await main.getByLabel("Branch").selectOption({ label: "Computer Science" });
  await main.getByLabel("CGPA", { exact: true }).fill("8");
  await main.getByLabel("Graduation year").selectOption({ index: 2 });
  await main.getByRole("button", { name: "Save profile" }).click();
  await expect(main.getByText("Profile saved.")).toBeVisible();
  await overview();
  await nextStep(page, "1 drive is open to you.", "See what is open");
  await main.getByRole("button", { name: "Apply to Graduate Engineer at Example Labs" }).click();
  await expect(page).toHaveURL(at("/student/applications"));
  await overview();
  await nextStep(page, "Your application is with the recruiter.", "Log in as recruiter");
  await logIn("recruiter");

  await nextStep(page, "1 applicant is waiting for your review.", "Open the applicants");
  await main.getByRole("button", { name: "Shortlist" }).click();
  await expect(main.getByTestId("application-status")).toHaveText("Shortlisted");
  await overview();
  await expect(page.getByRole("region", { name: "Applicants by status" }).getByRole("listitem")).toHaveText([
    "Applied: 0",
    "Shortlisted: 1",
    "Interviewed: 0",
    "Offered: 0",
    "Accepted: 0",
  ]);
  await nextStep(page, "1 applicant is between shortlist and offer.", "Open the applicants");
  await main.getByRole("button", { name: "Mark as interviewed" }).click();
  await main.getByLabel("Offered package").fill("750000");
  await main.getByLabel("Joining date").fill(soon());
  await main.getByRole("button", { name: "Make offer" }).click();
  await expect(main.getByTestId("application-status")).toHaveText("Offered");
  await overview();
  await nextStep(page, "Your offer is waiting for the student's answer.", "Log in as student");
  await logIn("student");

  await nextStep(page, "1 offer is waiting for your answer.", "Answer the offer");
  await main.getByLabel(/^Yes, accept this offer/).check();
  await main.getByRole("button", { name: /^Accept offer/ }).click();
  await expect(main.getByTestId("offer-status")).toHaveText("You accepted");
  await overview();
  await nextStep(page, "You have accepted an offer.", "Log in as officer");
  await logIn("officer");

  await nextStep(page, "An offer has been accepted.", "See the placement report");
  await expect(page.getByRole("region", { name: "Placement rate" })).toContainText("100% 1 of 1 student placed");
});

test("the officer's overview counts applications by status, and each count leads to those applications", async ({
  page,
}) => {
  await createOfficer(page);
  const byStatus = page.getByRole("region", { name: "Applications by status" });
  await expect(page.getByRole("region", { name: "Recent applications" })).toContainText("No applications yet.");
  await expect(byStatus).toHaveCount(0);

  await createStudent(page);
  await fillProfile(page);
  await createRecruiter(page);
  await postJob(page);
  await requestDrive(page);
  await approveAsOfficer(page, "Graduate Engineer");
  await switchTo(page, "student");
  // By now the overview shows what can be applied to.
  await expect(page.getByRole("region", { name: "Drives open to you" })).toContainText("Graduate Engineer");
  await applyTo(page, "Graduate Engineer");
  const main = page.getByRole("main");
  await open(main, "Withdraw");
  await main.getByLabel(/^Yes, withdraw this application/).check();
  await main.getByRole("button", { name: /^Withdraw from/ }).click();
  await expect(main.getByTestId("application-status")).toHaveText("Withdrawn");

  // The student's own overview: what became of their applications. No drive is left that they could apply to.
  await page.getByRole("link", { name: "Overview" }).click();
  const recent = page.getByRole("region", { name: "Recent applications" });
  await expect(recent.getByRole("row", { name: "Graduate Engineer Example Labs" })).toBeVisible();
  await expect(recent.getByTestId("recent-status")).toHaveText("Withdrawn");
  await expect(page.getByRole("region", { name: "Drives open to you" })).toHaveCount(0);
  await recent.getByRole("link", { name: "View all applications" }).click();
  await expect(page).toHaveURL(at("/student/applications"));

  await switchTo(page, "officer");
  await expect(recent.getByRole("row", { name: "Graduate Engineer Example Labs" })).toContainText("Test Student");
  await expect(byStatus.getByRole("listitem")).toHaveText([
    "Applied: 0",
    "Shortlisted: 0",
    "Interviewed: 0",
    "Offered: 0",
    "Accepted: 0",
    "Withdrawn: 1",
  ]);
  await byStatus.getByRole("link", { name: "Withdrawn" }).click();
  await expect(page).toHaveURL(/\/officer\/applications\?status=WITHDRAWN$/);
  await expect(page.getByRole("region", { name: "Applications at your college" }).getByRole("listitem")).toHaveCount(1);

  // The drive is still approved, but this student can't apply to it again. So the steps lead on to another job, not
  // back to a student who has nothing left to do.
  await page.getByRole("link", { name: "Overview" }).click();
  await nextStep(page, "Every application at your college has ended.", "Log in as recruiter");
  await main.getByRole("button", { name: "Log in as recruiter" }).click();
  await nextStep(page, "Every application to your drives has ended.");
  await postJob(page, { title: "Data Analyst" });
  await expect(page.getByRole("heading", { level: 1, name: "Data Analyst" })).toBeVisible();
  await page.getByRole("link", { name: "Overview" }).click();
  await nextStep(page, "One of your jobs has no open drive.", "Open the job");
  await expect(page.getByRole("heading", { level: 1, name: "Data Analyst" })).toBeVisible();
  await switchTo(page, "student");
  await nextStep(page, "No drive is open to you right now.", "Log in as recruiter");
});
