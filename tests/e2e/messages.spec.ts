// A short message confirms each step that leaves nothing else to say so (D28), against the local Supabase stack.
// All names are synthetic.
import { expect, test } from "@playwright/test";
import {
  at,
  confirmStep,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  message,
  postJob,
  profileMenu,
  requestDrive,
  switchTo,
} from "./demo-steps";

test("a step that leads to another page is confirmed there, once, and the message leaves by itself", async ({
  page,
}) => {
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page);
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  await expect(message(page)).toHaveText("Job posted.");
  // It is put into a place that was there before, so a screen reader reads it out.
  await expect(page.getByRole("status").filter({ hasText: "Job posted." })).toHaveCount(1);
  await expect(message(page)).toHaveCount(0);

  // Neither another page nor this one, loaded again, says it once more: the cookie it came in is gone.
  expect((await page.context().cookies()).map((c) => c.name)).not.toContain("message");
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL(at("/recruiter"));
  await page.getByRole("main").getByRole("link", { name: "Graduate Engineer" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Graduate Engineer" })).toBeVisible();
  await expect(message(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Graduate Engineer" })).toBeVisible();
  await expect(message(page)).toHaveCount(0);

  await confirmStep(page.getByRole("region", { name: "Manage this job" }), "Delete job", "Delete job");
  await expect(page).toHaveURL(at("/recruiter"));
  await expect(message(page)).toHaveText("Job deleted.");

  await (await profileMenu(page)).getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(at("/login"));
  await expect(message(page)).toHaveText("You are logged out.");
});

test("a step whose button is gone afterwards is confirmed on the same page", async ({ page }) => {
  test.setTimeout(90_000);
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page);
  // Here the form is still there and says it beside its button. Saying it twice would be too much.
  await expect(message(page)).toHaveCount(0);
  await createRecruiter(page);
  await postJob(page);
  await requestDrive(page);
  await expect(message(page)).toHaveText("Drive requested.");
  await switchTo(page, "officer");
  await page.goto("/officer/drives");
  await page.getByRole("button", { name: /^Approve Graduate Engineer/ }).click();
  await expect(message(page)).toHaveText("Drive approved.");

  await switchTo(page, "student");
  await page.goto("/student/drives");
  await page.getByRole("button", { name: /^Apply to Graduate Engineer/ }).click();
  await expect(page).toHaveURL(at("/student/applications"));
  await expect(message(page)).toHaveText("Application sent.");
});

test("a message never takes a click that is meant for the page", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page);
  await expect(message(page)).toBeVisible();
  const box = (await message(page).boundingBox())!;
  const under = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest("[data-testid=message]") !== null,
    [box.x + box.width / 2, box.y + box.height / 2],
  );
  expect(under, "what a click on the message would hit").toBe(false);
});

test("a button shows that the server is working on it, and can't be pressed twice", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  let sent = 0;
  await page.route("**/recruiter", async (route) => {
    if (route.request().method() === "POST") {
      sent += 1;
      await new Promise((done) => setTimeout(done, 1500));
    }
    await route.continue();
  });
  const button = (await profileMenu(page)).getByRole("button", { name: "Switch to officer" });
  await button.click();
  await expect(button).toBeDisabled();
  await button.click({ force: true });
  await expect(page).toHaveURL(at("/officer"));
  expect(sent).toBe(1);
});
