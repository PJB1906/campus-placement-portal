// Accessibility and layout checks on every page (Phase 8, PR 8.1), against the local Supabase stack.
// One visitor holds all three roles, with a job title, college name, company name and display names of the
// longest allowed length and no spaces, so wrapping is really tested. Each page is checked for:
//  - axe rules (WCAG 2.0 to 2.2 A and AA, includes contrast, names, landmarks, heading order), in light and dark;
//  - a title of its own;
//  - no sideways scrolling at this project's width.
// One test looks at every page in windows from 320px to 1400px wide, since a layout can break between two usual widths.
// Phone-only tests check the 360px width, also with the text size doubled, and that tap targets are at least 44px tall.
// Problems are collected and reported together, so one run shows everything that is wrong.
// All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe";
import {
  applyTo,
  approveAsOfficer,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  postJob,
  profileMenu,
  requestDrive,
  switchTo,
} from "./demo-steps";

const SITE = "Campus Placement Portal";
// The longest values the forms accept (job title and college 100, names 60), with no space to wrap at.
const LONG_TITLE = `Graduate${"x".repeat(92)}`;
const LONG_COLLEGE = `Sunrise${"x".repeat(93)}`;
const LONG_NAME = `Person${"x".repeat(54)}`;
/** Of ordinary words, because the test for broken words passes over those that nobody could fit in. */
const STUDENT_NAME = "Teststudent Longfamilyname";
const LONG_COMPANY = `Company${"x".repeat(53)}`;
/** Of long but ordinary words, for the same reason. */
const JOB_TITLE = "Telecommunications Infrastructure Trainee";

/** What a visitor sees before their demo starts: the home page, and the login pages with their first-login forms. */
const BEFORE_THE_DEMO = ["/", "/login", "/login/officer", "/login/recruiter", "/login/student"];

type Role = "officer" | "recruiter" | "student";
type Target = { path: string; role: Role | null; name: string; keepsPageTitle?: true; opensProfileMenu?: true };

/** Builds a world with every page filled in; returns the pages to visit, grouped by the role to act as. */
async function buildWorld(page: Page): Promise<Target[]> {
  await createOfficer(page, LONG_COLLEGE, LONG_NAME);
  await createStudent(page, STUDENT_NAME);
  await fillProfile(page, "8");
  await createRecruiter(page, LONG_NAME, LONG_COMPANY);
  await postJob(page, { title: LONG_TITLE });
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  const jobPath = new URL(page.url()).pathname;
  await requestDrive(page, `${LONG_COLLEGE}, Pune`);
  await approveAsOfficer(page, LONG_TITLE);
  await postJob(page, { title: JOB_TITLE });
  await requestDrive(page, `${LONG_COLLEGE}, Pune`);
  await approveAsOfficer(page, JOB_TITLE);
  // A second drive stays requested, so every role's page says that it waits for the officer.
  await postJob(page, { title: "Waiting Role" });
  await expect(page).toHaveURL(/\/recruiter\/jobs\/[0-9a-f-]{36}$/);
  const waitingJobPath = new URL(page.url()).pathname;
  await requestDrive(page, `${LONG_COLLEGE}, Pune`);
  await switchTo(page, "student");
  await applyTo(page, LONG_TITLE);
  await applyTo(page, JOB_TITLE);
  return [
    { path: "/login", role: null, name: "login" },
    { path: "/login/officer", role: null, name: "officer login" },
    { path: "/login/recruiter", role: null, name: "recruiter login" },
    { path: "/login/student", role: null, name: "student login" },
    { path: "/account", role: null, name: "account" },
    { path: "/benchmarks", role: null, name: "benchmarks" },
    { path: "/student", role: "student", name: "student home" },
    { path: "/student/settings", role: "student", name: "student settings" },
    { path: "/student/drives", role: "student", name: "student drives" },
    { path: "/student/applications", role: "student", name: "student applications" },
    { path: "/recruiter", role: "recruiter", name: "recruiter home" },
    { path: "/recruiter/settings", role: "recruiter", name: "recruiter settings" },
    { path: "/recruiter/jobs/new", role: "recruiter", name: "new job" },
    { path: jobPath, role: "recruiter", name: "job page" },
    // The same page for another job, so it has the same title.
    { path: waitingJobPath, role: "recruiter", name: "job page with a waiting drive", keepsPageTitle: true },
    {
      path: "/recruiter/jobs/00000000-0000-4000-8000-000000000000",
      role: "recruiter",
      name: "unknown job (404)",
      keepsPageTitle: true,
    },
    { path: "/officer", role: "officer", name: "officer home" },
    {
      path: "/officer",
      role: "officer",
      name: "officer home with the profile menu open",
      keepsPageTitle: true,
      opensProfileMenu: true,
    },
    { path: "/officer/settings", role: "officer", name: "officer settings" },
    { path: "/officer/drives", role: "officer", name: "officer drives" },
    { path: "/officer/applications", role: "officer", name: "officer applications" },
    { path: "/officer/reports", role: "officer", name: "officer reports" },
    { path: "/officer/reconciliation", role: "officer", name: "officer reconciliation" },
    { path: "/officer/usage", role: "officer", name: "officer usage" },
  ];
}

/** Opens each page (switching role when it changes; the world ends with the visitor acting as a student) and runs `check` on it; returns the problems found. */
async function visitAll(page: Page, targets: Target[], check: (t: Target) => Promise<string[]>): Promise<string[]> {
  const problems: string[] = [];
  let acting: Role | null = "student";
  for (const t of targets) {
    if (t.role && t.role !== acting) {
      await switchTo(page, t.role);
      acting = t.role;
    }
    await page.goto(t.path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Pages show a "Loading…" or "Checking…" line until their data arrives.
    await expect(page.getByText(/^(Loading…|Checking…)$/)).toHaveCount(0);
    // Parts that open on request are checked too: closed, their fields and buttons would be passed over.
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
    if (t.opensProfileMenu) await profileMenu(page);
    problems.push(...(await check(t)).map((p) => `${t.name} (${t.path}): ${p}`));
  }
  return problems;
}

/** A page wider than the window, and parts that stick out of it unseen, because something around them is cut off. */
async function overflowProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    const found =
      scrollWidth > clientWidth ? [`scrolls sideways: ${scrollWidth}px wide in a ${clientWidth}px window`] : [];
    // What is there for screen readers only sits in a box of one pixel.
    const unseen = (el: Element | null): boolean =>
      el !== null && (el.getBoundingClientRect().width <= 1 || unseen(el.parentElement));
    for (const el of document.querySelectorAll<HTMLElement>("main *, header *")) {
      const outside = Math.round(el.getBoundingClientRect().right - clientWidth);
      if (outside <= 1 || !el.checkVisibility({ visibilityProperty: true }) || unseen(el)) continue;
      const name = (el.textContent || el.tagName).trim().slice(0, 30);
      found.push(`<${el.tagName.toLowerCase()}> "${name}" ends ${outside}px outside the window`);
    }
    return found;
  });
}

/** Words drawn on more than one line, because what holds them has become too narrow. A very long one may break. */
async function brokenWordProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found = new Set<string>();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      if (!text.parentElement!.checkVisibility({ visibilityProperty: true })) continue;
      for (const { 0: word, index } of text.data.matchAll(/[\p{L}\p{N}]+/gu)) {
        if (word.length > 20) continue;
        const range = document.createRange();
        range.setStart(text, index);
        range.setEnd(text, index + word.length);
        const lines = new Set([...range.getClientRects()].map((r) => r.top));
        if (lines.size > 1) found.add(`"${word}" is broken in the middle`);
      }
    }
    return [...found];
  });
}

/**
 * WCAG 1.4.11: the edge of a text box, list or outlined button must stand out from what is behind it (the page, or
 * the card it sits on) by at least 3:1. Axe doesn't measure this. Colours are read through a canvas so any CSS colour
 * format works.
 */
async function borderContrastProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgb = (css: string): number[] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#000";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: number[], b: number[]) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    // An edge without colour is no edge; the canvas would read it as black and so pass it for the wrong reason.
    const seeThrough = (css: string) => /^rgba\(.*,\s*0\)$|^transparent$/.test(css);
    const behind = (el: HTMLElement): string => {
      for (let up = el.parentElement; up; up = up.parentElement) {
        const colour = getComputedStyle(up).backgroundColor;
        if (!seeThrough(colour)) return colour;
      }
      return "#fff";
    };
    const found: string[] = [];
    const controls = document.querySelectorAll<HTMLElement>(
      "input:not([type=hidden]):not([type=checkbox]), select, textarea, a[href], button",
    );
    for (const el of controls) {
      const s = getComputedStyle(el);
      if (s.borderTopStyle === "none" || Number.parseFloat(s.borderTopWidth) === 0) continue;
      if (el.getBoundingClientRect().height === 0) continue;
      if (seeThrough(s.borderTopColor)) continue;
      const against = ratio(rgb(s.borderTopColor), rgb(behind(el)));
      if (against < 3) {
        const name = (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("name") ?? "").trim();
        found.push(`${el.tagName.toLowerCase()} "${name.slice(0, 30)}" has an edge of only ${against.toFixed(1)}:1`);
      }
    }
    return found;
  });
}

test("every page passes the accessibility rules in light and dark, has its own title and fits the width", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const problems: string[] = [];

  for (const path of BEFORE_THE_DEMO) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/^(Loading…|Checking…)$/)).toHaveCount(0);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const found = [...(await axeProblems(page)), ...(await borderContrastProblems(page))];
      problems.push(...found.map((p) => `${path} before the demo in ${scheme}: ${p}`));
    }
    problems.push(...(await overflowProblems(page)).map((p) => `${path} before the demo: ${p}`));
    await page.emulateMedia({ colorScheme: "light" });
  }

  const targets = await buildWorld(page);
  const titles = new Map<string, string>();
  problems.push(
    ...(await visitAll(page, targets, async (t) => {
      const found: string[] = [];
      const title = await page.title();
      if (title === SITE || !title.endsWith(` | ${SITE}`)) found.push(`title is "${title}", not "<page> | ${SITE}"`);
      // Each page has a title of its own, so a screen reader user can tell the open tabs apart.
      // The unknown-job page streams, so Next has sent the job page's title before it finds the job missing.
      const same = t.keepsPageTitle ? undefined : titles.get(title);
      if (same) found.push(`title "${title}" is also the title of ${same}`);
      titles.set(title, t.name);
      found.push(...(await overflowProblems(page)));
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        found.push(...(await axeProblems(page)).map((p) => `in ${scheme}: ${p}`));
        found.push(...(await borderContrastProblems(page)).map((p) => `in ${scheme}: ${p}`));
      }
      await page.emulateMedia({ colorScheme: "light" });
      return found;
    })),
  );

  expect(problems).toEqual([]);
});

test("no page scrolls sideways or breaks a word in the middle, however wide the window is", async ({ page }, info) => {
  test.skip(info.project.name !== "laptop", "laptop only: the test sets every width itself");
  test.setTimeout(180_000);
  const usual = page.viewportSize()!;
  const atEveryWidth = async () => {
    const widths = new Map<string, number[]>();
    for (let width = 320; width <= 1400; width += 40) {
      await page.setViewportSize({ width, height: usual.height });
      for (const problem of [...(await overflowProblems(page)), ...(await brokenWordProblems(page))]) {
        widths.set(problem, [...(widths.get(problem) ?? []), width]);
      }
    }
    await page.setViewportSize(usual);
    return [...widths].map(([problem, at]) => `${problem} at ${at.join(", ")}px`);
  };

  const problems: string[] = [];
  for (const path of BEFORE_THE_DEMO) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/^(Loading…|Checking…)$/)).toHaveCount(0);
    problems.push(...(await atEveryWidth()).map((p) => `${path} before the demo: ${p}`));
  }
  problems.push(...(await visitAll(page, await buildWorld(page), atEveryWidth)));
  expect(problems).toEqual([]);
});

test("an unknown job shows a friendly 404 page, not Next's default", async ({ page }) => {
  await createOfficer(page);
  await createRecruiter(page);
  // The job page streams its content, so Next has already sent the status when it finds the job missing;
  // what the visitor sees is the friendly page.
  await page.goto("/recruiter/jobs/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the home page" })).toBeVisible();
  // For the same reason the title is the job page's own (D23).
  await expect(page).toHaveTitle("Job | Campus Placement Portal");
});

test("a keyboard user sees where focus is", async ({ page }) => {
  await page.goto("/");
  // The first stop is the skip link, the second is one of the page's own. Both lie on the dark bar at the top.
  const skip = page.getByRole("link", { name: "Skip to main content" });
  const home = page.getByRole("banner").getByRole("link", { name: "Campus Placement Portal" });
  for (const link of [skip, home]) {
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    const ring = await link.evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: Number.parseFloat(s.outlineWidth), colour: s.outlineColor };
    });
    expect(ring.style).not.toBe("none");
    expect(ring.width).toBeGreaterThanOrEqual(2);
    // White: the ring's usual dark blue would hardly show there.
    expect(ring.colour).toBe("rgb(255, 255, 255)");
  }
});

test("in a low window the menu beside the page scrolls, and nothing in it is squeezed", async ({ page }, info) => {
  test.skip(info.project.name !== "laptop", "laptop only: the menu stands above the page on the others");
  await createOfficer(page);
  // What is left of a small laptop's screen once the browser has taken its share and the visitor has zoomed in.
  await page.setViewportSize({ width: 1366, height: 480 });
  const box = async (name: string) => (await page.getByRole("link", { name }).boundingBox())!;
  const brand = await box("Campus Placement Portal");
  expect(brand.y).toBeGreaterThanOrEqual(0);
  expect(brand.y + brand.height, "the app's name ends above the menu").toBeLessThanOrEqual((await box("Overview")).y);
  await page.getByRole("link", { name: "Usage" }).click();
  await expect(page).toHaveURL(/\/officer\/usage$/);
});

test.describe("on a phone", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, "phone only: the 360px width and the tap-target size");
  });

  test("no page scrolls sideways at 360px wide, even with the browser's text size doubled", async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000);
    const targets = await buildWorld(page);
    await page.setViewportSize({ width: 360, height: 740 });
    // The setting a visitor with weak eyes changes in the browser. It is 16px unless they do.
    const browser = await context.newCDPSession(page);
    const setTextSize = async (px: number) => {
      await browser.send("Page.setFontSizes", { fontSizes: { standard: px } });
      const now = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
      expect(now, "the page follows the browser's text size").toBe(`${px}px`);
    };
    const problems = await visitAll(page, targets, async () => {
      const usual = await overflowProblems(page);
      await setTextSize(32);
      const doubled = await overflowProblems(page);
      await setTextSize(16);
      return [...usual, ...doubled.map((p) => `with the text size doubled, ${p}`)];
    });
    expect(problems).toEqual([]);
  });

  test("a link set in a sentence stays in the line of text", async ({ page }) => {
    // The empty states: a student with no profile yet and no applications.
    await createOfficer(page);
    await createStudent(page);
    for (const [path, name] of [
      ["/student/applications", "Find drives"],
      ["/student/drives", "Go to your profile"],
    ] as const) {
      await page.goto(path);
      const link = page.getByRole("main").getByRole("link", { name, exact: true });
      await expect(link).toBeVisible();
      // A link in a sentence may wrap onto the next line with the text, so each line of it is measured
      // on its own (a font that is a little wider, as on Linux, wraps "Find drives" at 412px).
      const look = await link.evaluate((el) => ({
        display: getComputedStyle(el).display,
        lineHeights: [...el.getClientRects()].map((r) => r.height),
      }));
      expect(look.display, `${name} on ${path}`).toBe("inline");
      // Each line is one line of text, not a 44px box in the middle of the sentence.
      expect(look.lineHeights.length, `${name} on ${path}`).toBeGreaterThan(0);
      for (const h of look.lineHeights) expect(h, `${name} on ${path}`).toBeLessThan(30);
    }
    await page.getByRole("link", { name: "Go to your profile" }).click();
    await expect(page.getByRole("region", { name: "Your profile" })).toBeVisible();
  });

  test("every link, button, field, tick box and opener is at least 44px tall", async ({ page }) => {
    test.setTimeout(180_000);
    const targets = await buildWorld(page);
    const problems = await visitAll(page, targets, async () =>
      page.evaluate(() => {
        const MIN = 44;
        const found: string[] = [];
        const controls = document.querySelectorAll<HTMLElement>(
          "a[href], button, select, textarea, summary, input:not([type=hidden])",
        );
        for (const el of controls) {
          // A tick box is clicked through its label, so the label's size counts.
          const box = el instanceof HTMLInputElement && el.type === "checkbox" ? (el.closest("label") ?? el) : el;
          const r = box.getBoundingClientRect();
          const style = getComputedStyle(box);
          if (r.height === 0 || style.visibility === "hidden" || box.closest("[aria-hidden=true]")) continue;
          // A link set in a line of text is exempt, as in WCAG 2.2.
          if (el instanceof HTMLAnchorElement && style.display === "inline") continue;
          if (r.height < MIN - 0.5) {
            const name = (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("name") ?? "").trim();
            found.push(`${el.tagName.toLowerCase()} "${name.slice(0, 40)}" is ${Math.round(r.height)}px tall`);
          }
        }
        return found;
      }),
    );
    expect(problems).toEqual([]);
  });
});
