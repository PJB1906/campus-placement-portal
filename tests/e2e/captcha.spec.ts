// "Try the demo" with Cloudflare's check switched on, as on the live site (Phase 9, PR 9.2). Cloudflare is never
// contacted: a stand-in for its script lets each test decide when the check passes, fails or expires. The local
// Supabase stack doesn't verify tokens, so these tests cover our own side of it.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe";
import { startServerWithCaptcha } from "./captcha-server";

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

/** Opens the home page with the stand-in, with Cloudflare out of reach, or with a filter's empty script in its place. */
async function openHome(page: Page, cloudflare: "stand-in" | "out of reach" | "replaced" = "stand-in") {
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    cloudflare === "out of reach"
      ? route.abort("connectionrefused")
      : route.fulfill({ contentType: "text/javascript", body: cloudflare === "stand-in" ? STAND_IN : "" }),
  );
  await page.goto(server.url);
}

const button = (page: Page) => page.getByRole("button", { name: "Try the demo" });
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

test("the button waits for the check, then starts the demo", async ({ page }) => {
  await openHome(page);
  await expect(button(page)).toBeDisabled();
  await expect(page.getByRole("status")).toHaveText("Checking your browser. This usually takes a moment.");
  await answer(page, "passes");
  expect(await page.evaluate(() => (window as WithCheck).check?.sitekey)).toBe("made-up-site-key");
  await expect(page.getByRole("status")).toHaveText("");
  await button(page).click();
  // The server refuses a form without a token, so getting here shows that the token was sent.
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("a check that expires closes the button until a new one passes", async ({ page }) => {
  await openHome(page);
  await answer(page, "passes");
  await expect(button(page)).toBeEnabled();
  await answer(page, "expires");
  await expect(button(page)).toBeDisabled();
  await answer(page, "passes");
  await expect(button(page)).toBeEnabled();
});

test("a visitor is told when the check fails, and can go on once it passes", async ({ page }) => {
  await openHome(page);
  await answer(page, "fails");
  const problem = page.getByRole("main").getByRole("alert");
  await expect(problem).toContainText("The check of your browser didn't work");
  await expect(button(page)).toBeDisabled();
  await answer(page, "passes");
  await expect(problem).toHaveCount(0);
  await expect(button(page)).toBeEnabled();
});

for (const cloudflare of ["out of reach", "replaced"] as const) {
  test(`a visitor is told when the check can't load: Cloudflare's script is ${cloudflare}`, async ({ page }) => {
    await openHome(page, cloudflare);
    await expect(page.getByRole("main").getByRole("alert")).toContainText("The check of your browser didn't work");
    await expect(button(page)).toBeDisabled();
  });
}

test("a form sent without the check is refused, and each try after that gets a new check", async ({
  page,
  context,
}) => {
  await openHome(page);
  // A used token is no good for another try, so a refused one must not leave its check behind. Next rebuilds this
  // part of the page after each refusal. Twice, because the second refusal leads to the address already open.
  for (const time of ["the first time", "the second time"]) {
    await page.waitForFunction(() => (window as WithCheck).check !== undefined);
    const shownBefore = await page.evaluate(() => (window as WithCheck).checksShown!);
    // What a script would do: press the button although it is closed.
    await button(page).evaluate((el: HTMLButtonElement) => {
      el.disabled = false;
      el.click();
    });
    await expect(page, time).toHaveURL(/\/\?error=captcha$/);
    await expect(page.getByRole("main").getByRole("alert"), time).toContainText("no demo was started");
    await page.waitForFunction((before) => (window as WithCheck).checksShown! > before, shownBefore);
    await expect(button(page), time).toBeDisabled();
  }
  expect((await context.cookies()).filter((c) => /^sb-/.test(c.name))).toEqual([]);

  await answer(page, "passes");
  await button(page).click();
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("coming back to the home page asks for a new check", async ({ page }) => {
  await openHome(page);
  await answer(page, "passes");
  await expect(button(page)).toBeEnabled();
  await page.getByRole("link", { name: /^Benchmarks/ }).click();
  await expect(page).toHaveURL(/\/benchmarks$/);
  await page.getByRole("link", { name: "Back to the home page" }).click();
  // Next kept the page while it was out of sight; the check that belonged to it is gone, so a new one is shown.
  await page.waitForFunction(() => (window as WithCheck).checksShown === 2);
  await expect(button(page)).toBeDisabled();
  await answer(page, "passes");
  await button(page).click();
  await expect(page).toHaveURL(/\/onboarding$/);
});

test("coming back after a failed check starts afresh, without the old message", async ({ page }) => {
  await openHome(page);
  await answer(page, "fails");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await page.getByRole("link", { name: /^Benchmarks/ }).click();
  await expect(page).toHaveURL(/\/benchmarks$/);
  await page.getByRole("link", { name: "Back to the home page" }).click();
  await page.waitForFunction(() => (window as WithCheck).checksShown === 2);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Checking your browser. This usually takes a moment.");
});

test("the home page passes the accessibility rules with the check on it", async ({ page }) => {
  await openHome(page);
  await page.waitForFunction(() => (window as WithCheck).check !== undefined);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await axeProblems(page), `while checking, in ${colorScheme}`).toEqual([]);
  }
  await answer(page, "fails");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  expect(await axeProblems(page), "after a failed check").toEqual([]);
});
