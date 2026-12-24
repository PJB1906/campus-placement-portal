// The pages in front of the demo (D29), against the local Supabase stack: the way back in, the logins side by side, the
// pictures of the app, and what a search engine, a chat or a phone gets to see. All names are synthetic.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SITE_NAME, SITE_URL } from "../../src/lib/site";
import { at, createOfficer, profileMenu } from "./demo-steps";

const header = (page: Page) => page.getByRole("banner").getByRole("navigation", { name: "Site" });

test("the header leads back to the role a visitor is logged in to, and else to the login", async ({
  page,
  baseURL,
}) => {
  await page.goto("/");
  await expect(header(page).getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  // The cookie that names the role stays behind when a demo is deleted after its 30 days.
  await page.context().addCookies([{ name: "demo_role", value: "OFFICER", url: baseURL! }]);
  await page.goto("/login");
  await expect(page.getByRole("region", { name: "Placement officer" })).toContainText("Start here");
  await expect(header(page).getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(header(page).getByRole("link", { name: "Back to the officer area" })).toHaveCount(0);

  await createOfficer(page);
  for (const path of ["/", "/benchmarks", "/account"]) {
    await page.goto(path);
    await expect(header(page).getByRole("link", { name: "Log in" }), path).toHaveCount(0);
    await header(page).getByRole("link", { name: "Back to the officer area" }).click();
    await expect(page, path).toHaveURL(at("/officer"));
  }

  await (await profileMenu(page)).getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(at("/login"));
  await expect(header(page).getByRole("link", { name: "Log in" })).toBeVisible();
});

test("each login leads straight to the others, and marks the one that is open", async ({ page }) => {
  await page.goto("/login/officer");
  for (const [name, path, title] of [
    ["Recruiter", "/login/recruiter", "Recruiter login"],
    ["Student", "/login/student", "Student login"],
    ["Placement officer", "/login/officer", "Placement officer login"],
  ] as const) {
    const roles = page.getByRole("navigation", { name: "Roles" });
    await roles.getByRole("link", { name }).click();
    await expect(page).toHaveURL(at(path));
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(roles.locator("[aria-current=page]")).toHaveText(name);
  }
});

test("a click anywhere on a role's card counts, before and after its first login", async ({ page }) => {
  /** Clicks where the words stand, whatever lies over them. */
  const clickOn = async (words: Locator) => {
    await words.scrollIntoViewIfNeeded();
    const { x, y } = (await words.boundingBox())!;
    await page.mouse.click(x + 5, y + 5);
  };
  await page.goto("/login");
  const card = page.getByRole("region", { name: "Placement officer" });
  await clickOn(card.getByRole("heading"));
  await expect(page).toHaveURL(at("/login/officer"));

  await createOfficer(page);
  await (await profileMenu(page)).getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(at("/login"));
  await clickOn(card.getByText("Test Officer"));
  await expect(page).toHaveURL(at("/officer"));
});

test("the home page shows the app itself, in light or in dark as the page is", async ({ page, isMobile }) => {
  await page.goto("/");
  const picture = page.getByRole("img", { name: isMobile ? /on a phone/ : /^The placement officer's overview/ });
  const shown = async () => {
    await expect(picture).toHaveCount(1);
    await expect.poll(() => picture.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    return picture.evaluate((el: HTMLImageElement) => el.currentSrc);
  };
  expect(await shown()).toContain("-light");
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await shown()).toContain("-dark");
  // The choice in the footer beats the device, here as in the role areas.
  await page.getByRole("contentinfo").getByText("Light", { exact: true }).click();
  expect(await shown()).toContain("-light");
});

test("the visitor doesn't load a picture that isn't shown", async ({ page }) => {
  const loaded: string[] = [];
  page.on("request", (request) => loaded.push(decodeURIComponent(request.url())));
  await page.goto("/");
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((done) => setTimeout(done, 50));
    }
  });
  await expect.poll(() => loaded.some((url) => url.includes("student-light"))).toBe(true);
  expect(loaded.filter((url) => url.includes("-dark"))).toEqual([]);
});

test("a shared link comes with a title, a sentence and a picture", async ({ page, request }) => {
  await page.goto("/");
  const meta = (name: string) => page.locator(`meta[property="${name}"], meta[name="${name}"]`).getAttribute("content");
  expect(await meta("og:title")).toBe(SITE_NAME);
  expect(await meta("og:description")).toContain("No real users.");
  expect(await meta("og:image:alt")).toContain(SITE_NAME);
  expect(await meta("twitter:card")).toBe("summary_large_image");
  // The address is the live site's, because whoever gets the link has no other. This build must have the same picture.
  const picture = new URL((await meta("og:image"))!);
  expect(picture.origin).toBe(SITE_URL);
  const answer = await request.get(picture.pathname + picture.search);
  expect([answer.status(), answer.headers()["content-type"]]).toEqual([200, "image/jpeg"]);
  // Another page keeps the picture, under its own title.
  await page.goto("/benchmarks");
  expect(await meta("og:title")).toBe(`Benchmarks | ${SITE_NAME}`);
  expect(await meta("og:image")).toContain(picture.pathname);
});

test("search engines find the public pages only, and phones an icon", async ({ page, request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  for (const line of ["Disallow: /officer", "Disallow: /account", `Sitemap: ${SITE_URL}/sitemap.xml`]) {
    expect(robots).toContain(line);
  }
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])).toEqual([
    `${SITE_URL}/`,
    `${SITE_URL}/benchmarks`,
    `${SITE_URL}/login`,
  ]);

  await page.goto("/");
  const manifest = await page.locator("link[rel=manifest]").getAttribute("href");
  const { icons } = (await (await request.get(manifest!)).json()) as { icons: { src: string }[] };
  const apple = await page.locator("link[rel=apple-touch-icon]").getAttribute("href");
  for (const src of [...icons.map((icon) => icon.src), apple!]) {
    const answer = await request.get(src);
    expect([src, answer.status(), answer.headers()["content-type"]]).toEqual([src, 200, "image/png"]);
  }
});
