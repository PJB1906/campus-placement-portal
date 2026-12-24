// The private, anonymous account behind a visitor's demo, against the local Supabase stack (never the real
// project). The first login to any role opens it; /account shows it and ends it. The role logins themselves are
// in roles.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { at, createOfficer, openLogin, profileMenu } from "./demo-steps";

const sessionCookies = async (page: Page) =>
  (await page.context().cookies()).filter((c) => /^sb-.+-auth-token/.test(c.name));

/** On the account page: ends the demo for good. */
async function endDemo(page: Page) {
  const end = page.getByRole("region", { name: "End this demo" });
  await end.getByLabel(/^Yes, end this demo/).check();
  await end.getByRole("button", { name: "End this demo" }).click();
  await expect(page).toHaveURL(at("/"));
}

async function accountReference(page: Page): Promise<string> {
  await page.goto("/account");
  return (await page.getByTestId("account-reference").textContent()) ?? "";
}

test("a visitor can start a private demo with their first login, and end it for good", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("main")).toContainText("deleted after 30 days");
  await openLogin(page);
  // How long a demo is kept is said wherever one can start, and on the account page.
  await expect(page.getByRole("main")).toContainText("deleted 30 days after you started it");
  await page.getByRole("link", { name: "Log in as officer" }).click();
  await expect(page).toHaveURL(at("/login/officer"));
  await expect(page.getByRole("main")).toContainText("deleted 30 days after you started it");
  // Looking around opens no account.
  expect(await sessionCookies(page)).toEqual([]);

  await createOfficer(page);
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1, name: "Your demo account" })).toBeVisible();
  await expect(page.getByText("private, anonymous demo account")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("deleted 30 days after you started it");

  // Ending can't be undone, so the browser asks for the tick first.
  const end = page.getByRole("region", { name: "End this demo" });
  await expect(end).toContainText("It doesn't delete anything sooner");
  const tick = end.getByLabel(/^Yes, end this demo/);
  expect(await tick.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
  await endDemo(page);
  expect(await sessionCookies(page)).toEqual([]);
  await page.goto("/officer");
  await expect(page).toHaveURL(at("/login/officer"));
  await expect(page.getByLabel("College name")).toHaveValue("");
});

test("a demo started after another one ended shows only its own records", async ({ page }) => {
  await createOfficer(page, "Sunrise College", "First Officer");
  await (await profileMenu(page)).getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL(at("/account"));
  await endDemo(page);

  // Only links from here on: Next keeps recent pages until the browser loads one afresh.
  await page.getByRole("link", { name: "Log in to the demo" }).click();
  // The home page has a link of the same name, so wait until the browser has left it.
  await expect(page).toHaveURL(at("/login"));
  await page.getByRole("link", { name: "Log in as officer" }).click();
  await expect(page).toHaveURL(at("/login/officer"));
  await expect(page.getByLabel("College name")).toHaveValue("");
  await page.getByLabel("Your display name").fill("Second Officer");
  await page.getByLabel("College name").fill("Moonlight College");
  await page.getByLabel("City").fill("Nagpur");
  await page.getByRole("button", { name: "Log in as officer" }).click();
  await expect(page).toHaveURL(at("/officer"));
  await (await profileMenu(page)).getByRole("link", { name: "Profile and settings" }).click();
  const college = page.getByRole("region", { name: "Your college" });
  await expect(college.getByLabel("College name")).toHaveValue("Moonlight College");
  await expect(page.getByText("First Officer")).toHaveCount(0);
});

test("a visitor can log out on the account page, and is told that the demo stays in this browser", async ({ page }) => {
  await createOfficer(page);
  await page.goto("/account");
  const stays = page.getByText("anyone who uses this browser can log in to it");
  await expect(stays).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(at("/login"));
  // Also said to a visitor who has logged out already.
  await page.goto("/account");
  await expect(stays).toBeVisible();
  await expect(page.getByRole("button", { name: "Log out" })).toHaveCount(0);
});

test("each visitor gets a separate account", async ({ browser }) => {
  const references: string[] = [];
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await createOfficer(page);
    references.push(await accountReference(page));
    await context.close();
  }
  expect(references[0]).toMatch(/^[0-9a-f]{8}$/);
  expect(references[0]).not.toBe(references[1]);
});

test("a visitor stays logged in after a reload", async ({ page }) => {
  await createOfficer(page);
  await page.reload();
  await expect(page.getByTestId("logged-in-as").filter({ visible: true })).toContainText("Test Officer");
});

test("the server sends visitors who aren't logged in to the right login page, before any page loads", async ({
  request,
}) => {
  for (const [path, login] of [
    ["/account", "/login"],
    ["/student", "/login/student"],
    ["/student/drives", "/login/student"],
    ["/recruiter", "/login/recruiter"],
    ["/officer", "/login/officer"],
    // The address of the page that the login pages replaced.
    ["/onboarding", "/login"],
  ] as const) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(307);
    expect(new URL(response.headers().location ?? "", "http://x").pathname, path).toBe(login);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the home page and the login pages say that the demo needs it", async ({ page }) => {
    // The last one is where a visitor ends up who opens the officer area directly.
    for (const path of ["/", "/login", "/officer"]) {
      await page.goto(path);
      // What the page shows as text: a search by text skips anything inside a noscript element.
      await expect(page.getByRole("main")).toContainText("The demo needs JavaScript.", { useInnerText: true });
    }
  });
});

test("the session cookie cannot be read by page scripts", async ({ page }) => {
  await createOfficer(page);
  const session = await sessionCookies(page);
  expect(session.length).toBeGreaterThan(0);
  for (const cookie of session) expect(cookie.httpOnly).toBe(true);
  expect(await page.evaluate(() => document.cookie)).not.toMatch(/auth-token/);
});

test("a login sent from an old tab keeps the account the visitor has", async ({ context }) => {
  // A tab opened before the demo started still shows the form of a first login.
  const stale = await context.newPage();
  await stale.goto("/login/recruiter");
  await expect(stale.getByLabel("Company name")).toBeVisible();

  const page = await context.newPage();
  await createOfficer(page);
  const reference = await accountReference(page);

  // Using the old form must not open (and orphan) a second account.
  await stale.getByLabel("Your display name").fill("Test Recruiter");
  await stale.getByLabel("Company name").fill("Example Labs");
  await stale.getByRole("button", { name: "Log in as recruiter" }).click();
  await expect(stale).toHaveURL(at("/recruiter"));
  expect(await accountReference(stale)).toBe(reference);
});

test("the proxy refreshes an expired session and keeps the same account", async ({ page, context }) => {
  await createOfficer(page);
  const reference = await accountReference(page);

  // The session cookie holds "base64-" + the session JSON. Mark it as expired.
  const readSession = async () => {
    const cookies = await sessionCookies(page);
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
  await expect(page.getByTestId("account-reference")).toHaveText(reference);
  const after = await readSession();
  expect(after.session.access_token).not.toBe(before.session.access_token);
  expect(after.session.expires_at).toBeGreaterThan(Date.now() / 1000);
});
