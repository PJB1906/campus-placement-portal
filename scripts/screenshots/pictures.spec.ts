// Walks through one placement and saves the README's pictures in docs/images, and those of the home page in
// src/app/pictures. All names are made up.
import { writeFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  applyTo,
  approveAsOfficer,
  confirmStep,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  message,
  postJob,
  requestDrive,
  switchTo,
} from "../../tests/e2e/demo-steps";

/** The picture as WebP, a fraction of the size. The browser converts it. */
async function asWebp(page: Page, png: Buffer): Promise<Buffer> {
  const bytes = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    const blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, png.toString("base64"));
  return Buffer.from(bytes);
}

test("one placement, from job to report", async ({ page }, info) => {
  test.setTimeout(180_000);
  /** Waits until the visitor's sign is there, if the page has one, and the message about the last step is gone. */
  const settled = async () => {
    if (!page.url().endsWith("/login")) await expect(page.getByRole("button", { name: /^Logged in as/ })).toBeVisible();
    await expect(message(page)).toHaveCount(0);
  };

  /** Saves a picture, on both widths or only on the one the README uses it for. */
  const save = async (name: string, only?: "laptop" | "phone") => {
    if (info.project.name === "home" || (only && only !== info.project.name)) return;
    await settled();
    await page.screenshot({ path: `docs/images/${info.project.name}-${name}.png` });
  };

  /**
   * Saves a picture for the home page, in light and in dark: the whole window, or the page beside the menu from one of
   * its parts on.
   */
  const saveForHome = async (name: string, project: "home" | "phone", from?: Locator) => {
    if (project !== info.project.name) return;
    await settled();
    await page.mouse.move(0, 0);
    const top = from ? (await from.boundingBox())!.y + (await page.evaluate(() => window.scrollY)) - 24 : 0;
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      const png = await page.screenshot(
        from ? { fullPage: true, clip: { x: 256, y: top, width: 1024, height: 680 } } : {},
      );
      writeFileSync(`src/app/pictures/${name}-${colorScheme}.webp`, await asWebp(page, png));
    }
    await page.emulateMedia({ colorScheme: "light" });
  };

  /** Scrolls until this part starts right below the bar at the top, so nothing of the part before it peeks out. */
  const showFrom = (part: Locator) => part.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 84));

  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Log in as officer" })).toBeVisible();
  await save("login", "laptop");
  // No real college may stand beside these made-up figures, so its name says that it is an example.
  await createOfficer(page, "Example College");
  await createStudent(page);
  await fillProfile(page, "8.2");
  await createRecruiter(page);
  for (const [title, minCgpa] of [
    ["Research Fellow", "9"],
    ["Data Analyst", "7"],
    ["Graduate Engineer", "7.5"],
  ] as const) {
    await postJob(page, { title, minCgpa });
    await requestDrive(page, "Example College, Pune");
    await approveAsOfficer(page, title);
  }

  await switchTo(page, "student");
  await page.goto("/student/drives");
  await expect(page.getByText("1 more drive at your college needs a higher CGPA.")).toBeVisible();
  // On a phone the menu and the title take most of the first screen, so start with the filters.
  if (info.project.name === "phone") await showFrom(page.getByRole("search"));
  await save("student-drives");
  await applyTo(page, "Graduate Engineer");
  await applyTo(page, "Data Analyst");

  await switchTo(page, "recruiter");
  await page.getByRole("link", { name: "Data Analyst" }).click();
  await page.getByRole("button", { name: "Shortlist" }).click();
  await expect(page.getByTestId("application-status")).toHaveText("Shortlisted");
  await page.goto("/recruiter");
  await page.getByRole("link", { name: "Graduate Engineer" }).click();
  const applicants = page.getByRole("region", { name: "Applicants" });
  const card = applicants.getByRole("listitem").filter({ hasText: "Test Student" }).first();
  await card.getByRole("button", { name: "Shortlist" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Shortlisted");
  await card.getByRole("button", { name: "Mark as interviewed" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Interviewed");
  await card.getByLabel("Offered package").fill("750000");
  await card.getByLabel("Joining date").fill(new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10));
  await card.getByLabel("Joining date").blur();
  await showFrom(page.getByRole("heading", { name: "Applicants" }));
  await save("recruiter-applicant");
  await saveForHome("recruiter", "home", applicants);
  await card.getByRole("button", { name: "Make offer" }).click();
  await expect(card.getByTestId("application-status")).toHaveText("Offered");

  await switchTo(page, "student");
  await page.goto("/student/applications");
  await expect(page.getByRole("button", { name: /^Accept offer/ })).toBeVisible();
  await saveForHome("student", "home", page.getByRole("region", { name: "Your applications" }));
  await saveForHome("phone", "phone");
  await confirmStep(page.getByRole("main"), /^Accept offer/, "Accept offer");
  await expect(page.getByTestId("offer-status")).toHaveText("You accepted");

  // One more job, whose request still waits, so the overview has something of everything.
  await switchTo(page, "recruiter");
  await postJob(page, { title: "Support Engineer" });
  await requestDrive(page, "Example College, Pune");
  await switchTo(page, "officer");
  await expect(page.getByTestId("next-step")).toHaveText("1 request is waiting for your answer.");
  // Tall enough for the whole chart of applications.
  if (info.project.name === "laptop") await page.setViewportSize({ width: 1366, height: 860 });
  await save("officer-overview", "laptop");
  await saveForHome("overview", "home");
  if (info.project.name === "laptop") await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/officer/reports");
  await expect(page.getByText(/7,50,000/).first()).toBeVisible();
  await save("officer-reports");
  await saveForHome("officer", "home", page.getByRole("region", { name: "Placement rate" }));
});
