// The officer's view of every application at their college (PR 5.2), against the local Supabase
// stack. All steps go through the real forms. All names are synthetic.
import { expect, test } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  postJob,
  requestDrive,
  switchTo,
} from "./demo-steps";

test("an officer sees the college's applications and filters them by status", async ({ page }) => {
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page, "8");
  await createRecruiter(page);
  let shortlistJob = "";
  for (const title of ["Graduate Engineer", "Data Analyst"]) {
    await postJob(page, { title });
    await requestDrive(page);
    if (title === "Data Analyst") shortlistJob = page.url();
    await approveAsOfficer(page, title);
  }
  await switchTo(page, "student");
  await applyTo(page, "Graduate Engineer");
  await applyTo(page, "Data Analyst");

  // The recruiter shortlists one of the two.
  await switchTo(page, "recruiter");
  await page.goto(shortlistJob);
  const applicant = page.getByRole("region", { name: "Applicants" }).getByRole("listitem");
  await applicant.getByRole("button", { name: "Shortlist" }).click();
  await expect(applicant.getByTestId("application-status")).toHaveText("Shortlisted");

  await switchTo(page, "officer");
  await page.getByRole("navigation").getByRole("link", { name: "Applications" }).click();
  await expect(page).toHaveURL(/\/officer\/applications$/);
  const list = page.getByRole("region", { name: "Applications at your college" });
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  await expect(list).toContainText("2 applications");
  const analyst = rows.filter({ hasText: "Data Analyst" });
  await expect(analyst).toContainText("Test Student");
  await expect(analyst).toContainText("Computer Science");
  await expect(analyst.getByTestId("application-status")).toHaveText("Shortlisted");

  // Filtering goes through the address bar, so the view can be shared or reloaded.
  const filters = page.getByRole("search", { name: "Filter applications" });
  await filters.getByLabel("Status").selectOption("SHORTLISTED");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/status=SHORTLISTED/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Data Analyst");
  await expect(list).toContainText("1 application");

  await filters.getByLabel("Status").selectOption("ACCEPTED");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(list).toContainText("No applications match your filters.");

  // The page stays in place when only its filters change, so the fields must follow the address too.
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(rows).toHaveCount(2);
  await expect(filters.getByLabel("Status")).toHaveValue("");
  await page.getByRole("link", { name: "Overview" }).click();
  await page.getByRole("region", { name: "Applications by status" }).getByRole("link", { name: "Shortlisted" }).click();
  await expect(rows).toHaveCount(1);
  await expect(filters.getByLabel("Status")).toHaveValue("SHORTLISTED");
  await page.getByRole("navigation").getByRole("link", { name: "Applications" }).click();
  await expect(rows).toHaveCount(2);
  await expect(filters.getByLabel("Status")).toHaveValue("");

  // A filter that fails the rules (typed into the address bar) is explained, and all are shown.
  await page.goto("/officer/applications?status=HIRED");
  await expect(filters.getByRole("alert")).toContainText("Those filters can't be used, so all applications are shown.");
  await expect(rows).toHaveCount(2);
});

test("an officer whose college has no applications is told so", async ({ page }) => {
  await createOfficer(page);
  await page.getByRole("navigation").getByRole("link", { name: "Applications" }).click();
  await expect(page.getByRole("region", { name: "Applications at your college" })).toContainText(
    "No applications at your college yet.",
  );
});
