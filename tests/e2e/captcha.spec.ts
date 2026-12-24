// A first login with Cloudflare's check switched on, as on the live site (D24, D25). Cloudflare is never contacted:
// a stand-in for its script lets each test decide when the check passes, fails or expires. The local Supabase stack
// doesn't verify tokens, so these tests cover our own side of it.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe";
import { startServerWithCaptcha } from "./captcha-server";
import { at } from "./demo-steps";

type Check = {
  sitekey: string;
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": () => void;
};
type WithCheck = Window & { check?: Check; checksShown?: number };

const STAND_IN = `
  window.checksShown = 0;
  window.turnstile = {
    render(box, options) { window.check = options; window.checksShown++; box.textContent = "stand-in check"; return "widget"; },
    remove() { delete window.check; },
  };`;

// One server for the whole file, so the tests of this file run one after another.
test.describe.configure({ mode: "default" });
let server: Awaited<ReturnType<typeof startServerWithCaptcha>>;
test.beforeAll(async () => {
  server = await startServerWithCaptcha("made-up-site-key");
});
test.afterAll(async () => {
  await server?.stop();
});

/** Opens a page with the stand-in, with Cloudflare out of reach, or with a filter's empty script in its place. */
async function open(page: Page, path: string, cloudflare: "stand-in" | "out of reach" | "replaced" = "stand-in") {
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    cloudflare === "out of reach"
      ? route.abort("connectionrefused")
      : route.fulfill({ contentType: "text/javascript", body: cloudflare === "stand-in" ? STAND_IN : "" }),
  );
  await page.goto(server.url + path);
}

async function fillIn(page: Page, college = "Sunrise College") {
  await page.getByLabel("Your display name").fill("Test Officer");
  await page.getByLabel("College name").fill(college);
  await page.getByLabel("City").fill("Pune");
}

const button = (page: Page) => page.getByRole("button", { name: "Log in as officer" });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const sessionCookies = async (page: Page) =>
  (await page.context().cookies()).filter((c) => /^sb-.+-auth-token/.test(c.name));

/** Waits until a check is on the page, then answers it. */
async function answer(page: Page, how: "passes" | "expires" | "fails", token = "made-up-token") {
  await page.waitForFunction(() => (window as WithCheck).check !== undefined);
  await page.evaluate(
    ([how, token]) => {
      const check = (window as WithCheck).check!;
      if (how === "passes") check.callback(token);
      if (how === "expires") check["expired-callback"]();
      if (how === "fails") check["error-callback"]();
    },
    [how, token] as const,
  );
}

test("the button waits for the check, then logs in", async ({ page }) => {
  await open(page, "/login/officer");
  await fillIn(page);
  await expect(button(page)).toBeDisabled();
  await expect(page.getByRole("status")).toHaveText("Checking your browser. This usually takes a moment.");
  await answer(page, "passes");
  expect(await page.evaluate(() => (window as WithCheck).check?.sitekey)).toBe("made-up-site-key");
  await expect(page.getByRole("status")).toHaveText("");
  await button(page).click();
  // The server refuses a first login without a token, so getting here shows that the token was sent.
  await expect(page).toHaveURL(at("/officer"));
});

test("only the first login asks for the check, and only its page contacts Cloudflare", async ({ page }) => {
  let asked = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "challenges.cloudflare.com") asked++;
  });
  await open(page, "/");
  await page.getByRole("link", { name: "Log in to the demo" }).click();
  await expect(page).toHaveURL(at("/login"));
  // The student's page has no form yet, so nothing to check.
  await page.getByRole("link", { name: "Log in as student" }).click();
  await expect(page.getByRole("main")).toContainText("A student needs a college");
  expect(asked).toBe(0);

  await page.goto(`${server.url}/login/officer`);
  await fillIn(page);
  await answer(page, "passes");
  await button(page).click();
  await expect(page).toHaveURL(at("/officer"));
  expect(asked).toBe(1);

  // The visitor has a demo now, so another role opens without a check.
  await page.goto(`${server.url}/login/recruiter`);
  await expect(page.getByRole("button", { name: "Log in as recruiter" })).toBeEnabled();
  await expect(page.getByRole("status")).toHaveText("");
  expect(asked).toBe(1);
});

test("a check that expires closes the button until a new one passes", async ({ page }) => {
  await open(page, "/login/officer");
  await answer(page, "passes");
  await expect(button(page)).toBeEnabled();
  await answer(page, "expires");
  await expect(button(page)).toBeDisabled();
  await answer(page, "passes");
  await expect(button(page)).toBeEnabled();
});

test("a visitor is told when the check fails, and can go on once it passes", async ({ page }) => {
  await open(page, "/login/officer");
  await answer(page, "fails");
  await expect(alert(page)).toContainText("The check of your browser didn't work");
  await expect(button(page)).toBeDisabled();
  await answer(page, "passes");
  await expect(alert(page)).toHaveCount(0);
  await expect(button(page)).toBeEnabled();
});

for (const cloudflare of ["out of reach", "replaced"] as const) {
  test(`a visitor is told when the check can't load: Cloudflare's script is ${cloudflare}`, async ({ page }) => {
    await open(page, "/login/officer", cloudflare);
    await expect(alert(page)).toContainText("The check of your browser didn't work");
    await expect(button(page)).toBeDisabled();
  });
}

test("a refused token is not used again: each try after it gets a new check", async ({ page }) => {
  await open(page, "/login/officer");
  await fillIn(page);
  for (const shown of [1, 2]) {
    await page.waitForFunction((count) => (window as WithCheck).checksShown === count, shown);
    // Longer than any real token, so our server refuses it. Supabase would do the same with one used before.
    await answer(page, "passes", "x".repeat(2049));
    await button(page).click();
    await page.waitForFunction((count) => (window as WithCheck).checksShown === count + 1, shown);
    await expect(alert(page)).toContainText("so you are not logged in");
    await expect(button(page)).toBeDisabled();
  }
  expect(await sessionCookies(page)).toEqual([]);

  // Nothing that was typed is lost.
  await expect(page.getByLabel("College name")).toHaveValue("Sunrise College");
  await answer(page, "passes");
  await button(page).click();
  await expect(page).toHaveURL(at("/officer"));
});

test("a login that a script sends without the check is refused", async ({ page }) => {
  await open(page, "/login/officer");
  await fillIn(page);
  await page.waitForFunction(() => (window as WithCheck).check !== undefined);
  await page.locator("form").evaluate((form: HTMLFormElement) => form.requestSubmit());
  await expect(alert(page)).toContainText("so you are not logged in");
  expect(await sessionCookies(page)).toEqual([]);
});

test("a typing mistake doesn't use up the check", async ({ page }) => {
  await open(page, "/login/officer");
  await fillIn(page, "<b>College</b>");
  await answer(page, "passes");
  await button(page).click();
  await expect(alert(page)).toContainText("College name:");
  expect(await sessionCookies(page)).toEqual([]);
  expect(await page.evaluate(() => (window as WithCheck).checksShown)).toBe(1);
  await page.getByLabel("College name").fill("Sunrise College");
  await button(page).click();
  await expect(page).toHaveURL(at("/officer"));
});

test("a login refused after the account was opened goes on without another check", async ({ page }) => {
  await open(page, "/login/officer");
  // A real college's name (scripts/e2e-db.ts): the form's own rules allow it, the database step refuses it.
  await fillIn(page, "Example Institute of Testing");
  await answer(page, "passes");
  await button(page).click();
  await expect(alert(page)).toContainText("the name of a real college");
  // The visitor has an account now, so the check is gone and the form is as it was.
  await expect(page.getByText("stand-in check")).toHaveCount(0);
  await expect(button(page)).toBeEnabled();
  await expect(page.getByLabel("City")).toHaveValue("Pune");
  await page.getByLabel("College name").fill("Sunrise College");
  await button(page).click();
  await expect(page).toHaveURL(at("/officer"));
});

test("coming back to the login asks for a new check", async ({ page }) => {
  await open(page, "/login/officer");
  await answer(page, "passes");
  await expect(button(page)).toBeEnabled();
  await page.getByRole("link", { name: "Choose another role" }).click();
  await expect(page).toHaveURL(at("/login"));
  await page.getByRole("link", { name: "Log in as officer" }).click();
  await expect(page).toHaveURL(at("/login/officer"));
  // Next kept the page while it was out of sight; the check that belonged to it is gone, so a new one is shown.
  await page.waitForFunction(() => (window as WithCheck).checksShown === 2);
  await expect(button(page)).toBeDisabled();
  await fillIn(page);
  await answer(page, "passes");
  await button(page).click();
  await expect(page).toHaveURL(at("/officer"));
});

test("coming back after a failed check starts afresh, without the old message", async ({ page }) => {
  await open(page, "/login/officer");
  await answer(page, "fails");
  await expect(alert(page)).toBeVisible();
  await page.getByRole("link", { name: "Choose another role" }).click();
  await expect(page).toHaveURL(at("/login"));
  await page.getByRole("link", { name: "Log in as officer" }).click();
  await page.waitForFunction(() => (window as WithCheck).checksShown === 2);
  await expect(alert(page)).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Checking your browser. This usually takes a moment.");
});

test("the login page passes the accessibility rules with the check on it", async ({ page }) => {
  await open(page, "/login/officer");
  await page.waitForFunction(() => (window as WithCheck).check !== undefined);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await axeProblems(page), `while checking, in ${colorScheme}`).toEqual([]);
  }
  await answer(page, "fails");
  await expect(alert(page)).toBeVisible();
  expect(await axeProblems(page), "after a failed check").toEqual([]);
});
