// Steps that can't be undone ask in a window first (D28), against the local Supabase stack. The steps themselves are
// tested where they belong (jobs, applicants, officer-drives, student-applications, student-offers, auth).
// All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe";
import { applyTo, approveAsOfficer, at, confirmStep, createOfficer, createRecruiter } from "./demo-steps";
import { createStudent, fillProfile, open, postJob, profileMenu, requestDrive, switchTo } from "./demo-steps";

const endDemo = (page: Page) => page.getByRole("region", { name: "End this demo" });

test("the window can be left without taking the step, and the keyboard goes back to its button", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/account");
  const button = endDemo(page).getByRole("button", { name: "End this demo" });
  const window = page.getByRole("alertdialog", { name: "End this demo for good?" });
  const cancel = window.getByRole("button", { name: "Cancel" });
  await expect(window).toHaveCount(0);

  // It opens on the harmless answer, and a screen reader is told what the step does.
  await button.click();
  await expect(cancel).toBeFocused();
  await expect(window).toHaveAccessibleDescription(/can't get back into it/);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect(await axeProblems(page), scheme).toEqual([]);
  }

  const leave: [string, () => Promise<void>][] = [
    ["Cancel", () => cancel.click()],
    ["Escape", () => page.keyboard.press("Escape")],
    ["a click beside the window", () => page.mouse.click(5, 5)],
  ];
  for (const [how, go] of leave) {
    if (!(await window.isVisible())) await button.click();
    // The window takes clicks only after a moment.
    await expect(window.getByRole("button", { name: "End this demo" }), how).toBeEnabled();
    await go();
    await expect(window, how).toHaveCount(0);
    await expect(button, how).toBeFocused();
  }
  // Nothing has happened.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your demo account" })).toBeVisible();
});

test("the keyboard stays inside the window while it is open", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/account");
  await endDemo(page).getByRole("button", { name: "End this demo" }).click();
  const window = page.getByRole("alertdialog");
  await expect(window).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    // The browser's own controls come after the window's; nothing on the page behind it does.
    const inside = await window.evaluate((el) => {
      const now = document.activeElement;
      return now === document.body || el.contains(now);
    });
    expect(inside, `after ${i + 1} times Tab`).toBe(true);
  }
});

test("the server refuses the step without the window's answer, and says so in the window", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/account");
  await endDemo(page).getByRole("button", { name: "End this demo" }).click();
  const window = page.getByRole("alertdialog");
  // What a page that was tampered with might send.
  await window.locator("input[name=confirm]").evaluate((el: HTMLInputElement) => (el.disabled = true));
  await window.getByRole("button", { name: "End this demo" }).click();
  await expect(window.getByRole("alert")).toContainText("Please confirm that you want to end this demo.");
  await page.reload();
  await expect(page).toHaveURL(at("/account"));

  // Opened again, the window has forgotten the refusal.
  await endDemo(page).getByRole("button", { name: "End this demo" }).click();
  await expect(window.getByRole("alert")).toHaveCount(0);
});

test("a double click on the page's button never takes the step", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/account");
  const button = endDemo(page).getByRole("button", { name: "End this demo" });
  const window = page.getByRole("alertdialog");
  // The second click lands beside the window. That must not close it again.
  await button.dblclick();
  await expect(window.getByRole("button", { name: "End this demo" })).toBeEnabled();
  const box = (await window.getByRole("button", { name: "End this demo" }).boundingBox())!;
  await page.keyboard.press("Escape");
  await expect(window).toHaveCount(0);
  // The worst case: the button on the page lies exactly where the window's button will be.
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await button.evaluate(
    (el, [left, top]) => Object.assign(el.style, { position: "fixed", left: `${left! - 20}px`, top: `${top! - 20}px` }),
    [x, y],
  );
  await page.mouse.dblclick(x, y);
  await expect(window.getByRole("button", { name: "End this demo" })).toBeEnabled();
  await page.reload();
  await expect(page).toHaveURL(at("/account"));
});

test("once the server is at it, the window stays until there is an answer", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/account");
  await page.route("**/account", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await endDemo(page).getByRole("button", { name: "End this demo" }).click();
  const window = page.getByRole("alertdialog");
  await window.getByRole("button", { name: "End this demo" }).click();
  await expect(window.getByRole("button", { name: "Ending…" })).toBeVisible();
  await expect(window.getByRole("button", { name: "Cancel" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(window).toBeVisible();
  await expect(page).toHaveURL(at("/"));
});

test("a window that is left open doesn't block the page the visitor goes back to", async ({ page }) => {
  await createOfficer(page);
  await (await profileMenu(page)).getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(at("/account"));
  await endDemo(page).getByRole("button", { name: "End this demo" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  // Next keeps the page with the window in the background.
  await page.goBack();
  await expect(page).toHaveURL(at("/officer"));
  await page.getByRole("link", { name: "Reports" }).click();
  await expect(page).toHaveURL(at("/officer/reports"));
  // Nor is it still there when the visitor comes to its page again.
  await page.goBack();
  await page.goForward();
  await (await profileMenu(page)).getByRole("link", { name: "Account" }).click();
  await expect(endDemo(page)).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("the page a step leads to can be used at once, though the window was open until then", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/account");
  await confirmStep(endDemo(page), "End this demo", "End this demo");
  await expect(page).toHaveURL(at("/"));
  await page.getByRole("link", { name: "Benchmarks", exact: true }).click();
  await expect(page).toHaveURL(at("/benchmarks"));
});

test("after a step, a keyboard user goes on from the card it was about", async ({ page }) => {
  test.setTimeout(90_000);
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page);
  await createRecruiter(page);
  await postJob(page);
  await requestDrive(page);
  await approveAsOfficer(page, "Graduate Engineer");
  await switchTo(page, "student");
  await applyTo(page, "Graduate Engineer");
  const card = page.getByRole("region", { name: "Your applications" }).getByRole("listitem").first();
  await confirmStep(card, /^Withdraw from/, "Withdraw");
  await expect(card.getByTestId("application-status")).toHaveText("Withdrawn");
  await expect(card).toBeFocused();
  // Its next stop is the first thing on that card.
  await page.keyboard.press("Tab");
  await expect(card.locator("summary").first()).toBeFocused();
  await open(card, "Job description");
});

test("a window fits the smallest phone, also with a long name in it", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page, { title: `Graduate${"x".repeat(92)}` });
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole("region", { name: "Manage this job" }).getByRole("button", { name: "Delete job" }).click();
  const box = (await page.getByRole("alertdialog").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(8);
  expect(box.x + box.width).toBeLessThanOrEqual(312);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(568);
});
