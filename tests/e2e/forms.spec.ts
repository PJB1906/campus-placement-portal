// How forms explain themselves (Phase 8, PR 8.2), against the local Supabase stack.
// - A refused form moves focus to its list of problems, and each field in error is marked and points at
//   its own message. That holds for a group of tick boxes and for a second refusal in a row.
// - Coming back to a page leaves focus alone, even if a form on it was refused before.
// - A hint is read as the field's description, not as part of its name.
// - An optional field says so.
// - The place where "saved" messages appear is on the page before anything is sent, so screen readers
//   announce the message when it arrives.
// All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe";
import {
  createOfficer,
  createRecruiter,
  officerDriveCard,
  open,
  postJob,
  requestDrive,
  switchTo,
  profileMenu,
} from "./demo-steps";

/** The accessibility rules the page breaks as it stands now, in light and in dark. */
async function problemsInBothSchemes(page: Page): Promise<string[]> {
  const found: string[] = [];
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    found.push(...(await axeProblems(page)).map((p) => `in ${colorScheme}: ${p}`));
  }
  await page.emulateMedia({ colorScheme: "light" });
  return found;
}

test("a refused form moves focus to its problems and marks the field in error", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/officer/settings");
  const college = page.getByRole("region", { name: "Your college" });
  const name = college.getByLabel("College name");
  const city = college.getByLabel("City");
  const save = college.getByRole("button", { name: "Save college" });
  const saved = college.getByRole("status");

  // The place for the "saved" message is already there, empty.
  await expect(saved).toHaveCount(1);
  await expect(saved).toHaveText("");

  await name.fill("<b>College</b>");
  await save.click();
  const problems = college.getByRole("alert");
  await expect(problems).toContainText("College name:");
  await expect(problems).toBeFocused();

  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription(/can only use letters, numbers and simple punctuation/);
  await expect(city).not.toHaveAttribute("aria-invalid");
  // "Please check the highlighted fields": the field in error looks different from the one that is fine.
  const edge = (field: typeof name) => field.evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(await edge(name)).not.toBe(await edge(city));
  expect(await problemsInBothSchemes(page)).toEqual([]);

  // Sent again with the same mistake, it is refused again, and focus goes back to the problems.
  await save.click();
  await expect(problems).toBeFocused();

  // Once the problem is fixed and saved, the field is no longer marked.
  await name.fill("Sunrise College of Engineering");
  await save.click();
  await expect(saved).toHaveText("College details saved.");
  // The message can be seen, not only read out: while empty it takes up a single pixel.
  expect((await saved.boundingBox())!.height).toBeGreaterThan(10);
  await expect(name).not.toHaveAttribute("aria-invalid");
  await expect(name).toHaveAccessibleDescription("");
});

test("coming back to a page leaves focus alone, even if a form on it was refused before", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/officer/settings");
  const college = page.getByRole("region", { name: "Your college" });
  await college.getByLabel("College name").fill("<b>College</b>");
  await college.getByRole("button", { name: "Save college" }).click();
  const problems = college.getByRole("alert");
  await expect(problems).toBeFocused();

  await page.getByRole("link", { name: "Drive requests" }).click();
  await expect(page).toHaveURL(/\/officer\/drives$/);
  await (await profileMenu(page)).getByRole("link", { name: "Profile and settings" }).click();
  await expect(page).toHaveURL(/\/officer\/settings$/);
  // Next kept the page while it was out of sight, so the old problems are still listed. If focus were
  // going to jump there it would do so as the page is shown, so let two frames pass before looking.
  await expect(problems).toBeVisible();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0)))),
  );
  await expect(problems).not.toBeFocused();
});

test("a refused group of tick boxes is marked and says what is wrong", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page, { title: "Unrequested Role" });
  const drives = page.getByRole("region", { name: "Drives" });
  const group = drives.getByRole("group", { name: "Request this job as a drive at" });
  const box = group.getByRole("checkbox");
  const edgeWidth = () => group.locator("div").evaluate((el) => getComputedStyle(el).borderTopWidth);
  await expect(box).not.toHaveAttribute("aria-invalid");
  expect(await edgeWidth()).toBe("0px");

  await drives.getByRole("button", { name: "Request drive" }).click();
  await expect(drives.getByRole("alert")).toBeFocused();
  await expect(group).toHaveAccessibleDescription(/Choose at least one college\.$/);
  await expect(box).toHaveAttribute("aria-invalid", "true");
  expect(await edgeWidth()).not.toBe("0px");
  expect(await problemsInBothSchemes(page)).toEqual([]);

  // With one ticked, the request goes through.
  await requestDrive(page);
});

test("a hint is read as the field's description, not as part of its name", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await page.goto("/recruiter/jobs/new");

  const cgpa = page.getByLabel("Minimum CGPA");
  await expect(cgpa).toHaveAccessibleName("Minimum CGPA (optional)");
  await expect(cgpa).toHaveAccessibleDescription("Leave empty for no minimum.");

  const branches = page.getByRole("group", { name: "Branches" });
  await expect(branches).toHaveAccessibleName("Branches (optional)");
  await expect(branches).toHaveAccessibleDescription("Tick none to accept every branch.");
});

test("an optional date says so, and its hint is its description", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page, { title: "Dated Role" });
  await requestDrive(page);
  await switchTo(page, "officer");
  await page.goto("/officer/drives");

  const card = officerDriveCard(page, "Dated Role");
  await open(card, "Set a drive date");
  const date = card.getByLabel("Drive date");
  await expect(date).toHaveAccessibleName("Drive date (optional)");
  await expect(date).toHaveAccessibleDescription("Within the next 12 months. Leave it empty to clear the date.");
});
