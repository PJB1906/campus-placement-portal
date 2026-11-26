// Roles in a private demo world (D16): onboarding, switching, role isolation and world isolation.
// Runs against the local Supabase stack. All names are synthetic.
// Next.js keeps recently visited pages mounted but hidden, so page-level lookups use visible: true.
import { expect, test, type Page } from "@playwright/test";

async function startDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

async function createOfficer(page: Page, college = "Sunrise College") {
  const section = page.getByRole("region", { name: "Placement officer" });
  await section.getByLabel("Your display name").fill("Test Officer");
  await section.getByLabel("College name").fill(college);
  await section.getByLabel("City").fill("Pune");
  await section.getByRole("button", { name: "Create officer role" }).click();
  await expect(page).toHaveURL(/\/officer$/);
}

async function createStudent(page: Page) {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Student" });
  await section.getByLabel("Your display name").fill("Test Student");
  await section.getByRole("button", { name: "Create student role" }).click();
  await expect(page).toHaveURL(/\/student$/);
}

async function createRecruiter(page: Page) {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Recruiter" });
  await section.getByLabel("Your display name").fill("Test Recruiter");
  await section.getByLabel("Company name").fill("Example Labs");
  await section.getByRole("button", { name: "Create recruiter role" }).click();
  await expect(page).toHaveURL(/\/recruiter$/);
}

const SECTION: Record<string, string> = { officer: "Placement officer", recruiter: "Recruiter", student: "Student" };

test("one visitor can act as officer, recruiter and student, switching between them", async ({ page }) => {
  await startDemo(page);
  await expect(page.getByRole("region", { name: "Student" })).toContainText("Create one as a placement officer first");

  await createOfficer(page);
  await expect(page.getByTestId("acting-as").filter({ visible: true })).toContainText("officer");
  await expect(page.getByTestId("college-name").filter({ visible: true })).toContainText("Sunrise College, Pune");

  await page.getByRole("link", { name: "Switch role" }).click();
  const recruiter = page.getByRole("region", { name: "Recruiter" });
  await recruiter.getByLabel("Your display name").fill("Test Recruiter");
  await recruiter.getByLabel("Company name").fill("Example Labs");
  await recruiter.getByRole("button", { name: "Create recruiter role" }).click();
  await expect(page).toHaveURL(/\/recruiter$/);
  await expect(page.getByTestId("company-name").filter({ visible: true })).toContainText("Example Labs");

  await createStudent(page);
  await expect(page.getByTestId("college-name").filter({ visible: true })).toContainText("Sunrise College, Pune");

  await page.getByRole("link", { name: "Switch role" }).click();
  await page.getByRole("button", { name: "Act as officer" }).click();
  await expect(page).toHaveURL(/\/officer$/);
  await expect(page.getByTestId("acting-as").filter({ visible: true })).toContainText("Test Officer");
});

test("each role is kept out of the other roles' areas by the server", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createRecruiter(page);
  await createStudent(page);

  const areas = { officer: "/officer", recruiter: "/recruiter", student: "/student" };
  for (const [role, home] of Object.entries(areas)) {
    await page.goto("/onboarding");
    // The student role was created last, so the active role is never the one being switched to.
    await page
      .getByRole("region", { name: SECTION[role]! })
      .getByRole("button", { name: `Act as ${role}` })
      .click();
    await expect(page).toHaveURL(new RegExp(`${home}$`));

    // Acting as this role: each other area sends the visitor back to their own with a 307.
    for (const other of Object.values(areas).filter((path) => path !== home)) {
      const response = await page.request.get(other, { maxRedirects: 0 });
      expect(response.status(), `${role} -> ${other}`).toBe(307);
      expect(new URL(response.headers().location ?? "", "http://x").pathname, `${role} -> ${other}`).toBe(home);
    }
  }
});

test("a role cookie for a role the visitor doesn't hold gets them nowhere", async ({ page, context }) => {
  await startDemo(page);
  await createOfficer(page);

  // The visitor sets the cookie by hand to a role they never created.
  await context.addCookies([
    { name: "demo_role", value: "STUDENT", domain: new URL(page.url()).hostname, path: "/", httpOnly: true },
  ]);
  await page.goto("/student");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { level: 1, name: "Student" })).toHaveCount(0);
});

test("visitors never see each other's colleges", async ({ browser }) => {
  const first = await browser.newContext();
  const a = await first.newPage();
  await startDemo(a);
  await createOfficer(a, "Hidden Valley College");
  await first.close();

  const second = await browser.newContext();
  const b = await second.newPage();
  await startDemo(b);
  await expect(b.getByRole("region", { name: "Student" })).toContainText("Create one as a placement officer first");
  await expect(b.getByText("Hidden Valley College")).toHaveCount(0);
  await second.close();
});

test("the officer can rename their college, and bad input is explained", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);

  const college = page.getByRole("region", { name: "Your college" });
  await college.getByLabel("College name").fill("<b>College</b>");
  await college.getByRole("button", { name: "Save college" }).click();
  await expect(college.getByRole("alert")).toContainText("College name:");

  await college.getByLabel("College name").fill("Sunrise College of Engineering");
  await college.getByRole("button", { name: "Save college" }).click();
  await expect(college.getByRole("status")).toHaveText("College details saved.");
  await expect(page.getByTestId("college-name").filter({ visible: true })).toContainText(
    "Sunrise College of Engineering, Pune",
  );
});
