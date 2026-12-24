// The menu behind the visitor's sign at the top of every page of a role (D27), against the local Supabase stack: who is
// logged in, the settings, straight to another role, light or dark, and out. All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe";
import { at, createOfficer, createRecruiter, postJob, profileMenu, requestDrive } from "./demo-steps";

// With the menu's movements, as most visitors see it. The other tests run without any (playwright.config.ts).
test.use({ contextOptions: { reducedMotion: "no-preference" } });

/** The page's own background, as the browser draws it. */
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("the sign opens a menu that says who is logged in, and closes without losing one's place", async ({ page }) => {
  await createOfficer(page);
  const sign = page.getByRole("button", { name: /Logged in as officer Test Officer/ });
  const menu = page.getByRole("group", { name: "Profile menu" });
  await expect(sign).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeHidden();

  await sign.click();
  await expect(sign).toHaveAttribute("aria-expanded", "true");
  await expect(menu).toContainText("Test Officer");
  await expect(menu).toContainText("Sunrise College");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect(await axeProblems(page), scheme).toEqual([]);
  }

  // Escape closes it, also from inside, and leaves a keyboard user where they were.
  await menu.getByRole("link", { name: "Profile and settings" }).focus();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(sign).toBeFocused();
  // The same after a click on words in it, which take no focus.
  await sign.click();
  await menu.getByText("Appearance").click();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(sign).toBeFocused();

  // A click beside it closes it, and so does moving on with the keyboard past its last entry.
  await sign.click();
  await expect(menu).toBeVisible();
  // At the title's start: on a phone the menu lies over the rest of it.
  await page.getByRole("heading", { level: 1 }).click({ position: { x: 5, y: 10 } });
  await expect(menu).toBeHidden();
  await sign.click();
  await menu.getByRole("button", { name: "Log out" }).focus();
  await page.keyboard.press("Tab");
  await expect(menu).toBeHidden();
});

test("the menu leads to the settings, straight to another role, to the account and out", async ({ page }) => {
  await createOfficer(page);
  // A role that isn't set up yet starts with its own login page.
  await expect((await profileMenu(page)).getByRole("link", { name: "Set up student" })).toHaveAttribute(
    "href",
    "/login/student",
  );
  await createRecruiter(page);
  await (await profileMenu(page)).getByRole("button", { name: "Switch to officer" }).click();
  await expect(page).toHaveURL(at("/officer"));

  await (await profileMenu(page)).getByRole("link", { name: "Profile and settings" }).click();
  await expect(page).toHaveURL(at("/officer/settings"));
  await expect(page.getByRole("group", { name: "Profile menu" })).toBeHidden();
  // The settings are not a page of the role's own menu, so nothing is marked there.
  await expect(page.getByRole("navigation", { name: "Placement officer pages" })).toBeVisible();
  await expect(page.getByRole("navigation").locator("[aria-current]").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Your college" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your display name" })).toBeVisible();

  await (await profileMenu(page)).getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(at("/account"));
  await page.goto("/officer/reports");
  await (await profileMenu(page)).getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(at("/login"));
});

test("going back to the page before closes the menu", async ({ page }) => {
  await createOfficer(page);
  await page.getByRole("link", { name: "Reports" }).click();
  await expect(page).toHaveURL(at("/officer/reports"));
  const menu = await profileMenu(page);
  await page.goBack();
  await expect(page).toHaveURL(at("/officer"));
  await expect(menu).toBeHidden();
});

test("in a low window every entry of the menu can still be reached", async ({ page }) => {
  await createOfficer(page);
  // A phone held sideways, or a laptop with the page made larger.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 360 });
  const menu = await profileMenu(page);
  const box = (await menu.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(360);
  await menu.getByText("Dark", { exact: true }).click();
  await expect(menu.getByRole("radio", { name: "Dark" })).toBeChecked();
  await menu.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(at("/login"));
});

test("light or dark can be chosen, stays chosen, and can follow the device again", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await createOfficer(page);
  const light = await background(page);
  const choose = async (name: string) => {
    const menu = await profileMenu(page);
    // By its label, as a visitor does: the radio button itself is only there for the keyboard and screen readers.
    await menu.getByText(name, { exact: true }).click();
    await expect(menu.getByRole("radio", { name })).toBeChecked();
  };
  await expect((await profileMenu(page)).getByRole("radio", { name: "Automatic" })).toBeChecked();

  const otherTab = await page.context().newPage();
  await otherTab.emulateMedia({ colorScheme: "light" });
  await otherTab.goto("/");
  await choose("Dark");
  const dark = await background(page);
  expect(dark).not.toBe(light);
  // At once in another tab,
  await expect.poll(() => background(otherTab)).toBe(dark);
  await otherTab.close();
  // after a reload, on another page and outside the role's area.
  for (const path of ["/officer/reports", "/", "/officer"]) {
    await page.goto(path);
    expect(await background(page), path).toBe(dark);
  }
  await expect((await profileMenu(page)).getByRole("radio", { name: "Dark" })).toBeChecked();

  // The choice beats the device, whichever way round.
  await choose("Light");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await background(page)).toBe(light);
  await choose("Automatic");
  expect(await background(page)).toBe(dark);
  await page.reload();
  expect(await background(page)).toBe(dark);
});

test("the title and the sign stay in sight on a long page", async ({ page, isMobile }) => {
  await createOfficer(page);
  await createRecruiter(page);
  await postJob(page);
  await requestDrive(page);
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 360 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.getByRole("button", { name: /Logged in as recruiter/ })).toBeInViewport({ ratio: 1 });
  const title = page.getByRole("heading", { level: 1, name: "Graduate Engineer" });
  // Above the page there is room for one bar only: the one with the sign.
  if (!isMobile && page.viewportSize()!.width >= 1024) await expect(title).toBeInViewport({ ratio: 1 });

  // What a keyboard user moves to comes out from under the bar. Here it starts there.
  const link = page.getByRole("main").getByRole("link", { name: "log in as officer" });
  const top = () => link.evaluate((el) => el.getBoundingClientRect().top);
  await link.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 10));
  expect(await top()).toBeLessThan(20);
  await link.focus();
  const bars = page.locator("header, main > :first-child").filter({ visible: true });
  const bottom = await bars.evaluateAll((els) =>
    Math.max(...els.map((el) => (getComputedStyle(el).position === "sticky" ? el.getBoundingClientRect().bottom : 0))),
  );
  expect(bottom).toBeGreaterThan(50);
  expect(await top()).toBeGreaterThanOrEqual(bottom);
});
