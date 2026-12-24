// Walks through one placement and saves the README's pictures in docs/images. All names are made up.
import { expect, test, type Locator } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  confirmStep,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  message,
  postJob,
  requestDrive,
  switchTo,
} from "../../tests/e2e/demo-steps";

test("one placement, from job to report", async ({ page }, info) => {
  test.setTimeout(180_000);
  /** Saves a picture, on both widths or only on the one the README uses it for. */
  const save = async (name: string, only?: "laptop" | "phone") => {
    if (only && only !== info.project.name) return;
    await expect(message(page)).toHaveCount(0);
    await page.screenshot({ path: `docs/images/${info.project.name}-${name}.png` });
  };

  /** Scrolls until this part starts right below the bar at the top, so nothing of the part before it peeks out. */
  const showFrom = (part: Locator) => part.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 84));

  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Log in as officer" })).toBeVisible();
  await save("login", "laptop");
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
  // On a phone the menu and the title take most of the first screen, so start with the filters.
  if (info.project.name === "phone") await showFrom(page.getByRole("search"));
  await save("student-drives");
  await applyTo(page, "Graduate Engineer");
  await applyTo(page, "Data Analyst");

  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Data Analyst" }).click();
  await page.getByRole("button", { name: "Shortlist" }).click();
  await expect(page.getByTestId("application-status")).toHaveText("Shortlisted");
  await page.goto("/recruiter");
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
  await showFrom(page.getByRole("heading", { name: "Applicants" }));
  await save("recruiter-applicant");
  await card.getByRole("button", { name: "Make offer" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Offered");

  await switchTo(page, "student");
  await page.goto("/student/applications");
  await confirmStep(page.getByRole("main"), /^Accept offer/, "Accept offer");
  await expect(page.getByTestId("offer-status")).toHaveText("You accepted");

  // One more job, whose request still waits, so the overview has something of everything.
  await switchTo(page, "recruiter");
  await postJob(page, { title: "Support Engineer" });
  await requestDrive(page);
  await switchTo(page, "officer");
  await expect(page.getByTestId("next-step")).toHaveText("1 request is waiting for your answer.");
  // Tall enough for the whole chart of applications.
  if (info.project.name === "laptop") await page.setViewportSize({ width: 1366, height: 860 });
  await save("officer-overview", "laptop");
  if (info.project.name === "laptop") await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/officer/reports");
  await expect(page.getByText(/7,50,000/).first()).toBeVisible();
  await save("officer-reports");
});
