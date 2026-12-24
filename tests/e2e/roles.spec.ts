// The role logins (D25) and the private demo world behind them (D16): each role has its own login, a visitor can
// switch and log out, and neither roles nor visitors can reach what isn't theirs.
// Runs against the local Supabase stack. All names are synthetic.
// Next.js keeps recently visited pages mounted but hidden, so page-level lookups use visible: true.
import { expect, test } from "@playwright/test";
import { at, createOfficer, createRecruiter, createStudent, openLogin, switchTo, profileMenu } from "./demo-steps";

const AREAS = { officer: "/officer", recruiter: "/recruiter", student: "/student" };

test("one visitor can log in as officer, recruiter and student, and switch between them", async ({ page }) => {
  await openLogin(page);
  // A student needs a college, which only the officer can set up.
  await page.getByRole("link", { name: "Log in as student" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Student login" })).toBeVisible();
  await expect(page.getByRole("main").getByText("A student needs a college")).toBeVisible();
  await expect(page.getByRole("button", { name: "Log in as student" })).toHaveCount(0);
  await page.getByRole("link", { name: "Log in as officer first" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Placement officer login" })).toBeVisible();

  await createOfficer(page);
  await expect(page.getByTestId("logged-in-as").filter({ visible: true })).toContainText("officer");
  await expect(page.getByTestId("college-name").filter({ visible: true })).toContainText("Sunrise College, Pune");

  // The login page shows which role is in use. The menu behind the visitor's sign has the other roles too.
  await page.goto("/login");
  await expect(page.getByRole("region", { name: "Placement officer" })).toContainText("You are logged in");
  await page.getByRole("link", { name: "Log in as recruiter" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Recruiter login" })).toBeVisible();
  // Found by its role, so never one of the hidden pages.
  const main = page.getByRole("main");
  await main.getByLabel("Your display name").fill("Test Recruiter");
  await main.getByLabel("Company name").fill("Example Labs");
  await main.getByRole("button", { name: "Log in as recruiter" }).click();
  await expect(page).toHaveURL(at("/recruiter"));
  await expect(page.getByTestId("company-name").filter({ visible: true })).toContainText("Example Labs");

  await createStudent(page);
  await expect(page.getByTestId("college-name").filter({ visible: true })).toContainText("Sunrise College, Pune");

  await (await profileMenu(page)).getByRole("button", { name: "Switch to officer" }).click();
  await expect(page).toHaveURL(at("/officer"));
  await expect(page.getByTestId("logged-in-as").filter({ visible: true })).toContainText("Test Officer");
});

test("logging out closes the area but keeps the demo", async ({ page }) => {
  await createOfficer(page);
  await (await profileMenu(page)).getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(at("/login"));

  // The server closes the area, and going back doesn't bring the old page up again.
  const closed = await page.request.get("/officer", { maxRedirects: 0 });
  expect(closed.status()).toBe(307);
  expect(new URL(closed.headers().location ?? "", "http://x").pathname).toBe("/login/officer");
  await page.goBack();
  await expect(page).toHaveURL(at("/login/officer"));
  await expect(page.getByTestId("college-name").filter({ visible: true })).toHaveCount(0);

  // The role's own login page now takes one click, and the college is still there.
  await page.goto("/login/officer");
  await expect(page.getByRole("main")).toContainText("Test Officer");
  await page.getByRole("button", { name: "Log in as officer" }).click();
  await expect(page).toHaveURL(at("/officer"));
  await expect(page.getByTestId("college-name").filter({ visible: true })).toContainText("Sunrise College, Pune");
});

test("a typing mistake in a first login is explained, keeps what was typed and starts no demo", async ({ page }) => {
  await page.goto("/login/officer");
  await page.getByLabel("Your display name").fill("Test Officer");
  await page.getByLabel("College name").fill("<b>College</b>");
  await page.getByLabel("City").fill("Pune");
  await page.getByRole("button", { name: "Log in as officer" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("College name:");
  await expect(page.getByLabel("City")).toHaveValue("Pune");
  expect((await page.context().cookies()).filter((c) => /^sb-/.test(c.name))).toEqual([]);

  // A real college's name (scripts/e2e-db.ts) passes the form's own rules; the database step refuses it.
  await page.getByLabel("College name").fill("Example Institute of Testing");
  await page.getByRole("button", { name: "Log in as officer" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("the name of a real college");
  await expect(page.getByLabel("City")).toHaveValue("Pune");

  await page.getByLabel("College name").fill("Sunrise College");
  await page.getByRole("button", { name: "Log in as officer" }).click();
  await expect(page).toHaveURL(at("/officer"));
});

test("each role is kept out of the other roles' areas by the server", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await createStudent(page);

  for (const [role, home] of Object.entries(AREAS)) {
    // The student role was created last, so the active role is never the one being switched to.
    await switchTo(page, role as keyof typeof AREAS);

    // Logged in to this role: each other area sends the visitor back to their own with a 307.
    for (const other of Object.values(AREAS).filter((path) => path !== home)) {
      const response = await page.request.get(other, { maxRedirects: 0 });
      expect(response.status(), `${role} -> ${other}`).toBe(307);
      expect(new URL(response.headers().location ?? "", "http://x").pathname, `${role} -> ${other}`).toBe(home);

      // In the browser they land on their own area, not on the other one or an error page.
      await page.goto(other);
      await expect(page).toHaveURL(at(home));
      await expect(page.getByTestId("logged-in-as").filter({ visible: true })).toContainText(`Logged in as ${role}`);
    }
  }
});

test("a role cookie for a role the visitor doesn't hold gets them nowhere", async ({ page, context }) => {
  await createOfficer(page);

  // The visitor sets the cookie by hand to a role they never created.
  await context.addCookies([
    { name: "demo_role", value: "STUDENT", domain: new URL(page.url()).hostname, path: "/", httpOnly: true },
  ]);
  await page.goto("/student");
  await expect(page).toHaveURL(at("/login/student"));
  await expect(page.getByRole("heading", { level: 1, name: "Student overview" })).toHaveCount(0);
});

test("a role cookie left behind by a deleted demo doesn't count as being logged in", async ({ page, context }) => {
  await page.goto("/login");
  await context.addCookies([
    { name: "demo_role", value: "OFFICER", domain: new URL(page.url()).hostname, path: "/", httpOnly: true },
  ]);
  await page.reload();
  const officer = page.getByRole("region", { name: "Placement officer" });
  await expect(officer).toContainText("Start here");
  await expect(officer).not.toContainText("You are logged in");
});

test("visitors never see each other's colleges", async ({ browser }) => {
  const first = await browser.newContext();
  const a = await first.newPage();
  await createOfficer(a, "Hidden Valley College");
  await first.close();

  // Neither before the second visitor has a demo, nor once they have one.
  const second = await browser.newContext();
  const b = await second.newPage();
  await b.goto("/login/student");
  await expect(b.getByRole("main")).toContainText("A student needs a college");
  await createRecruiter(b);
  await b.goto("/login/student");
  await expect(b.getByRole("main")).toContainText("A student needs a college");
  await expect(b.getByText("Hidden Valley College")).toHaveCount(0);
  await second.close();
});

test("the officer can rename their college, and bad input is explained", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/officer/settings");
  const college = page.getByRole("region", { name: "Your college" });
  await college.getByLabel("College name").fill("<b>College</b>");
  await college.getByRole("button", { name: "Save college" }).click();
  await expect(college.getByRole("alert")).toContainText("College name:");

  await college.getByLabel("College name").fill("Sunrise College of Engineering");
  await college.getByRole("button", { name: "Save college" }).click();
  await expect(college.getByRole("status")).toHaveText("College details saved.");
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByTestId("college-name").filter({ visible: true })).toContainText(
    "Sunrise College of Engineering, Pune",
  );
});

test("a name saved from an old tab never lands on another role", async ({ page, context }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await page.goto("/recruiter/settings");
  const form = page.getByRole("region", { name: "Your display name" });
  await form.getByLabel("Display name").fill("Another Recruiter");
  // In a second tab the visitor goes on as the officer.
  const other = await context.newPage();
  await switchTo(other, "officer");
  const answer = page.waitForResponse((r) => r.request().method() === "POST" && r.status() === 200);
  await form.getByRole("button", { name: "Save name" }).click();
  await answer;
  await other.reload();
  await expect(other.getByTestId("logged-in-as")).toContainText("Test Officer");
});

test("a new display name shows at the top of the page at once", async ({ page }) => {
  await createOfficer(page);
  const who = page.getByTestId("logged-in-as").filter({ visible: true });
  await expect(who).toContainText("Test Officer");
  await page.goto("/officer/settings");
  const form = page.getByRole("region", { name: "Your display name" });
  await form.getByLabel("Display name").fill("Another Officer");
  await form.getByRole("button", { name: "Save name" }).click();
  await expect(form.getByRole("status")).toHaveText("Name saved.");
  await expect(who).toContainText("Another Officer");
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("main")).toContainText(/Hello,\s*Another Officer/);
});
