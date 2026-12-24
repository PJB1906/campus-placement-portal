// Walks through one placement and saves the README's pictures in docs/images. All names are made up.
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
  startDemo,
  switchTo,
} from "../../tests/e2e/demo-steps";

test("one placement, from job to report", async ({ page }, info) => {
  test.setTimeout(180_000);
  const save = (name: string) => page.screenshot({ path: `docs/images/${info.project.name}-${name}.png` });

  await startDemo(page);
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page, "8.2");
  await createRecruiter(page);
  for (const [title, minCgpa] of [
    ["Research Fellow", "9"],
    ["Data Analyst", "7"],
    ["Graduate Engineer", "7.5"],
  ] as const) {
    await postJob(page, { title, minCgpa });
    await requestDrive(page);
    await approveAsOfficer(page, title);
  }

  await switchTo(page, "student");
  await page.goto("/student/drives");
  await expect(page.getByText("1 more drive at your college needs a higher CGPA.")).toBeVisible();
  await page.getByRole("heading", { name: "Drives you can apply to" }).evaluate((el) => el.scrollIntoView());
  await save("student-drives");
  await applyTo(page, "Graduate Engineer");

  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  const applicants = page.getByRole("region", { name: "Applicants" });
  const card = applicants.getByRole("listitem").filter({ hasText: "Test Student" }).first();
  await card.getByRole("button", { name: "Shortlist" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Shortlisted");
  await card.getByRole("button", { name: "Mark as interviewed" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Interviewed");
  await card.getByLabel("Offered package").fill("750000");
  await card.getByLabel("Joining date").fill(new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10));
  await card.getByLabel("Joining date").blur();
  await page.getByRole("heading", { name: "Applicants" }).evaluate((el) => el.scrollIntoView());
  await save("recruiter-applicant");
  await card.getByRole("button", { name: "Make offer" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Offered");

  await switchTo(page, "student");
  await page.goto("/student/applications");
  await page.getByLabel(/^Yes, accept this offer/).check();
  await page.getByRole("button", { name: /^Accept offer/ }).click();
  await expect(page.getByTestId("application-status").first()).toHaveText("Accepted");

  await switchTo(page, "officer");
  await page.goto("/officer/reports");
  await expect(page.getByText(/7,50,000/).first()).toBeVisible();
  await save("officer-reports");
});
