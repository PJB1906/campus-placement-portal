// Motion (D28), against the local Supabase stack, for a visitor whose device doesn't ask for less of it: what moves,
// that it is soon over, and that it never gets in the way. All other tests run without motion (playwright.config.ts).
// All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  at,
  confirmStep,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  postJob,
  requestDrive,
  switchTo,
} from "./demo-steps";

test.use({ contextOptions: { reducedMotion: "no-preference" } });

type Moving = { name: string; delay: number; end: number; covered: boolean };

/** The parts of the page that are arriving right now, in the order they stand on the page. */
async function arriving(page: Page, atLeast: number): Promise<Moving[]> {
  const found = await page.waitForFunction((least) => {
    const main = [...document.querySelectorAll("main")].find((el) => el.checkVisibility());
    const moving = document.getAnimations().flatMap((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target;
      const name = (a as CSSAnimation).animationName;
      if (!target || !main?.contains(target) || !["arrive", "appear"].includes(name)) return [];
      return [{ target, name, time: a.effect!.getComputedTiming() }];
    });
    const parts = moving.filter((m) => m.target.parentElement === main);
    if (parts.length < least) return false;
    parts.sort((a, b) => (a.target.compareDocumentPosition(b.target) & 4 ? -1 : 1));
    return parts.map(({ target, name, time }) => {
      const { x, y, width, height } = target.getBoundingClientRect();
      const inSight = y + height / 2 < innerHeight;
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      return { name, delay: time.delay!, end: Number(time.endTime), covered: inSight && !target.contains(hit) };
    });
  }, atLeast);
  return (await found.jsonValue()) as Moving[];
}

const stillMoving = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);

test("the parts of a page arrive one after another, are there within a second, and can be clicked at once", async ({
  page,
}) => {
  await createOfficer(page);
  await page.getByRole("link", { name: "Reports" }).click();
  await expect(page).toHaveURL(at("/officer/reports"));
  const parts = await arriving(page, 4);
  const delays = parts.map((p) => p.delay);
  expect(delays).toEqual(delays.toSorted((a, b) => a - b));
  expect(new Set(delays).size).toBeGreaterThan(2);
  expect(Math.max(...parts.map((p) => p.end))).toBeLessThanOrEqual(1000);
  expect(parts.filter((p) => p.covered)).toEqual([]);

  // Then everything is at rest, in its place.
  await expect.poll(() => stillMoving(page)).toBe(0);
  const atRest = await page
    .getByRole("main")
    .locator("> *")
    .evaluateAll((els) => els.map((el) => `${getComputedStyle(el).opacity} ${getComputedStyle(el).translate}`));
  expect(new Set(atRest)).toEqual(new Set(["1 none"]));
});

test("figures count up when their page opens, and never jump back to zero before a visitor's eyes", async ({
  page,
}) => {
  // Every number the figure shows while it can be seen, frame by frame.
  await page.addInitScript(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    (function look() {
      const figures = [...document.querySelectorAll("[data-testid=usage-total]")];
      const figure = figures.find((el) => el.checkVisibility({ opacityProperty: true }));
      const now = Number.parseInt(figure?.textContent?.replaceAll(",", "") ?? "");
      if (!Number.isNaN(now) && now !== seen.at(-1)) seen.push(now);
      requestAnimationFrame(look);
    })();
  });
  /** What it has shown since the last time this was asked. */
  const shown = async () => {
    await expect(page.getByTestId("usage-total").filter({ visible: true })).toBeVisible();
    await expect.poll(() => stillMoving(page)).toBe(0);
    await page.waitForTimeout(300); // the count is a script's, so it is not among the page's animations
    return page.evaluate(() => (window as unknown as { seen: number[] }).seen.splice(0));
  };
  const goingUp = (numbers: number[]) => numbers.toSorted((a, b) => a - b);
  /** The same total, added up from the part of the page that shows it for each role. */
  const added = async () => {
    const texts = await page.getByRole("region", { name: "Events per role" }).getByRole("listitem").allTextContents();
    return texts.reduce((sum, text) => sum + Number.parseInt(text.split(": ")[1]!.replaceAll(",", "")), 0);
  };
  const usage = page.getByRole("link", { name: "Usage" });

  await createOfficer(page);
  await usage.click();
  const first = await shown();
  expect(first).toEqual(goingUp(first));
  expect(first[0]).toBeLessThan(first.at(-1)!);
  expect(first.at(-1)).toBe(await added());

  // Pressed again on the page itself, the figure is simply a newer one: every page that is opened adds to it.
  await usage.click();
  await expect.poll(async () => (await shown()).at(-1) ?? 0).toBeGreaterThan(first.at(-1)!);
  const [newer] = await page.getByTestId("usage-total").filter({ visible: true }).allTextContents();
  expect(Number.parseInt(newer!.replaceAll(",", ""))).toBe(await added());

  // It counts again when the visitor comes back, though Next has kept the page.
  await page.getByRole("link", { name: "Reports" }).click();
  await expect(page).toHaveURL(at("/officer/reports"));
  await usage.click();
  const second = await shown();
  expect(second[0]).toBeLessThan(second.at(-1)!);
  expect(second.at(-1)).toBe(await added());

  // On the first page a visitor loads, the server's figure is there before the script.
  await page.reload();
  const loaded = await shown();
  expect(loaded).toEqual(goingUp(loaded));
  expect(loaded.at(-1)).toBe(await added());
});

test("every part of the home page is there once it is scrolled to, and on paper", async ({ page }) => {
  await page.goto("/");
  const parts = page.locator("main > .on-sight");
  await expect(parts).toHaveCount(6);
  const seen = (i: number) =>
    parts.nth(i).evaluate((el) => `${getComputedStyle(el).opacity} ${getComputedStyle(el).translate}`);
  await expect.poll(() => seen(5), "the last part, before the visitor gets there").toMatch(/^0 /);
  for (let i = 0; i < 6; i++) {
    await parts.nth(i).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await expect.poll(() => seen(i), `part ${i + 1}`).toBe("1 0px");
  }
  // On paper all of it is there at once, also what the visitor can't see on the screen at that moment.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => seen(5)).toMatch(/^0 /);
  await page.emulateMedia({ media: "print" });
  for (let i = 0; i < 6; i++) expect(await seen(i), `part ${i + 1} on paper`).toBe("1 none");
});

test("the marker in the menu glides to the page that opens", async ({ page }) => {
  await createOfficer(page);
  const menu = page.getByRole("navigation", { name: "Placement officer pages" });
  const list = menu.getByRole("list");
  const marker = () =>
    list.evaluate((el) => {
      const s = getComputedStyle(el, "::before");
      return [s.left, s.top].map((v) => Math.round(Number.parseFloat(v)));
    });
  const place = (name: string) =>
    menu
      .getByRole("link", { name })
      .evaluate((el) => [el, el.closest("ul")!].map((e) => e.getBoundingClientRect()))
      .then(([link, ul]) => [Math.round(link!.x - ul!.x), Math.round(link!.y - ul!.y)]);
  expect(await marker()).toEqual(await place("Overview"));

  await menu.getByRole("link", { name: "Usage" }).click();
  const gliding = await page.waitForFunction(() =>
    document
      .getAnimations()
      .some((a) => a instanceof CSSTransition && (a.effect as KeyframeEffect).pseudoElement === "::before"),
  );
  expect(await gliding.jsonValue()).toBe(true);
  await expect.poll(marker).toEqual(await place("Usage"));
});

test("whoever asks for less motion sees none, and every figure at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await createRecruiter(page);
  await postJob(page);
  await expect(page.getByRole("heading", { level: 1, name: "Graduate Engineer" })).toBeVisible();
  await page.evaluate(() => {
    const count = { most: 0 };
    Object.assign(window, { count });
    const look = () => {
      // A placeholder's pause before it shows is no movement.
      const moving = document.getAnimations().filter((a) => {
        return !(a.effect as KeyframeEffect).target?.matches(".animate-wait");
      });
      count.most = Math.max(count.most, moving.length);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByText("Jobs posted")).toBeVisible();
  const tile = page.locator("dl > div").filter({ hasText: "Jobs posted" }).filter({ visible: true });
  expect(await tile.getByRole("definition").first().textContent()).toBe("1");
  await page.getByRole("button", { name: /^Logged in as/ }).click();
  await expect(page.getByRole("group", { name: "Profile menu" })).toBeVisible();
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  await page.getByRole("region", { name: "Manage this job" }).getByRole("button", { name: "Delete job" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { count: { most: number } }).count.most)).toBe(0);
});

test("one application from the job to its end works the same with motion on", async ({ page }) => {
  test.setTimeout(120_000);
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
  await expect(card.getByRole("alertdialog")).toHaveCount(0);
});
