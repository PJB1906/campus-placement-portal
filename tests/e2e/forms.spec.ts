// How forms explain themselves (Phase 8, PR 8.2), against the local Supabase stack.
// - A refused form moves focus to its list of problems, and each field in error is marked and points at
//   its own message.
// - A hint is read as the field's description, not as part of its name.
// - An optional field says so.
// - The place where "saved" messages appear is on the page before anything is sent, so screen readers
//   announce the message when it arrives.
// All names are synthetic.
import { expect, test } from "@playwright/test";
import { createOfficer, createRecruiter, postJob, requestDrive, startDemo, switchTo } from "./demo-steps";

test("a refused form moves focus to its problems and marks the field in error", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  const college = page.getByRole("region", { name: "Your college" });
  const name = college.getByLabel("College name");
  const city = college.getByLabel("City");

  // The place for the "saved" message is already there, empty.
  await expect(college.getByRole("status")).toHaveCount(1);
  await expect(college.getByRole("status")).toHaveText("");

  await name.fill("<b>College</b>");
  await college.getByRole("button", { name: "Save college" }).click();
  const problems = college.getByRole("alert");
  await expect(problems).toContainText("College name:");
  await expect(problems).toBeFocused();

  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toHaveAccessibleDescription(/can only use letters, numbers and simple punctuation/);
  await expect(city).not.toHaveAttribute("aria-invalid");
  // "Please check the highlighted fields": the field in error looks different from the one that is fine.
  const edge = (field: typeof name) => field.evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(await edge(name)).not.toBe(await edge(city));

  // Once the problem is fixed and saved, the field is no longer marked.
  await name.fill("Sunrise College of Engineering");
  await college.getByRole("button", { name: "Save college" }).click();
  await expect(college.getByRole("status")).toHaveText("College details saved.");
  await expect(name).not.toHaveAttribute("aria-invalid");
  await expect(name).toHaveAccessibleDescription("");
});

test("a hint is read as the field's description, not as part of its name", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createRecruiter(page);
  await page.goto("/recruiter/jobs/new");

  const cgpa = page.getByLabel("Minimum CGPA");
  await expect(cgpa).toHaveAccessibleName("Minimum CGPA (optional)");
  await expect(cgpa).toHaveAccessibleDescription("Leave empty for no minimum.");

  const branches = page.getByRole("group", { name: "Branches" });
  await expect(branches).toHaveAccessibleDescription("Tick none to accept every branch.");
});

test("an optional date says so, and its hint is its description", async ({ page }) => {
  await startDemo(page);
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page, { title: "Dated Role" });
  await requestDrive(page);
  await switchTo(page, "officer");
  await page.goto("/officer/drives");

  const card = page.getByRole("region", { name: "Drive requests" }).getByRole("listitem").filter({
    hasText: "Dated Role",
  });
  const date = card.getByLabel("Drive date");
  await expect(date).toHaveAccessibleName("Drive date (optional)");
  await expect(date).toHaveAccessibleDescription("Within the next 12 months. Leave it empty to clear the date.");
});
