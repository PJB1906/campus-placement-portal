// Anonymous demo sign-in against the local Supabase stack (never the real project).
// "Try the demo" leads to /onboarding, where the visitor picks roles; /account shows the account.
import { expect, test } from "@playwright/test";

test("a visitor can start a private demo account and sign out again", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("deleted after 30 days");
  await page.getByRole("button", { name: "Try the demo" }).click();

  // How long a demo is kept is said before starting it, while using it and on the account page.
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("main")).toContainText("deleted 30 days after you started it");
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1, name: "Your demo account" })).toBeVisible();
  await expect(page.getByText("private, anonymous demo account")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("deleted 30 days after you started it");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Try the demo" })).toBeVisible();
});

test("the account page sends signed-out visitors to the home page", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/$/);
});

test("each visitor gets a separate account", async ({ browser }) => {
  const references: string[] = [];
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Try the demo" }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await page.goto("/account");
    references.push((await page.getByTestId("account-reference").textContent()) ?? "");
    await context.close();
  }
  expect(references[0]).toMatch(/^[0-9a-f]{8}$/);
  expect(references[0]).not.toBe(references[1]);
});

test("a signed-in visitor stays signed in after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.goto("/account");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Your demo account" })).toBeVisible();
});

test("signed-out visitors are redirected by the server, not after the page loads", async ({ request }) => {
  for (const path of ["/account", "/onboarding", "/student", "/recruiter", "/officer"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(new URL(response.headers().location ?? "", "http://x").pathname, path).toBe("/");
  }
});

test("a failed sign-in shows an error", async ({ page }) => {
  for (const [error, message] of [
    ["signin", "Could not start a demo account"],
    ["captcha", "no demo was started"],
    ["busy", "Too many demos were started in the last hour"],
  ] as const) {
    await page.goto(`/?error=${error}`);
    await expect(page.getByRole("main").getByRole("alert"), error).toContainText(message);
  }
  // Anything else in the address says nothing.
  await page.goto("/?error=constructor");
  await expect(page.getByRole("button", { name: "Try the demo" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the home page says that the demo needs it", async ({ page }) => {
    await page.goto("/");
    // What the page shows as text: a search by text skips anything inside a noscript element.
    await expect(page.getByRole("main")).toContainText("The demo needs JavaScript.", { useInnerText: true });
  });
});

test("the session cookie cannot be read by page scripts", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.goto("/account");
  const session = (await context.cookies()).filter((c) => /^sb-.+-auth-token/.test(c.name));
  expect(session.length).toBeGreaterThan(0);
  for (const cookie of session) expect(cookie.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toMatch(/auth-token/);
});

test("starting the demo while already signed in keeps the same account", async ({ context }) => {
  // A tab opened while signed out still shows the "Try the demo" button.
  const stale = await context.newPage();
  await stale.goto("/");

  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.goto("/account");
  const reference = await page.getByTestId("account-reference").textContent();

  // Using the old button must not create (and orphan) a second account.
  await stale.getByRole("button", { name: "Try the demo" }).click();
  await expect(stale).toHaveURL(/\/onboarding$/);
  await stale.goto("/account");
  await expect(stale.getByTestId("account-reference")).toHaveText(reference ?? "");
});

test("the proxy refreshes an expired session and keeps the same account", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.goto("/account");
  const reference = await page.getByTestId("account-reference").textContent();

  // The session cookie holds "base64-" + the session JSON. Mark it as expired.
  const readSession = async () => {
    const cookies = (await context.cookies()).filter((c) => /^sb-.+-auth-token/.test(c.name));
    expect(cookies, "session cookie should not be split into chunks").toHaveLength(1);
    const cookie = cookies[0]!;
    const session = JSON.parse(Buffer.from(cookie.value.replace(/^base64-/, ""), "base64url").toString("utf8"));
    return { cookie, session: session as { access_token: string; expires_at: number } };
  };
  const before = await readSession();
  const expired = { ...before.session, expires_at: Math.floor(Date.now() / 1000) - 60 };
  await context.addCookies([
    { ...before.cookie, value: `base64-${Buffer.from(JSON.stringify(expired)).toString("base64url")}` },
  ]);

  await page.reload();
  await expect(page.getByTestId("account-reference")).toHaveText(reference ?? "");
  const after = await readSession();
  expect(after.session.access_token).not.toBe(before.session.access_token);
  expect(after.session.expires_at).toBeGreaterThan(Date.now() / 1000);
});
