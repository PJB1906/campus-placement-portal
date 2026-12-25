// The officer's view of every application at their college (PR 5.2), against the local Supabase
// stack. All steps go through the real forms. All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
import { axeProblems } from "./axe";
import {
  applyTo,
  approveAsOfficer,
  createOfficer,
  createRecruiter,
  createStudent,
  fillProfile,
  postJob,
  requestDrive,
  switchTo,
} from "./demo-steps";
import { localSupabaseEnv } from "./local-supabase";

/** The rows of the list, without the one with the headings. */
const rowsOf = (page: Page) =>
  page.getByRole("region", { name: "Applications at your college" }).getByRole("row").filter({ hasNotText: "Sort by" });

test("an officer sees the college's applications and filters them by status", async ({ page }) => {
  test.setTimeout(120_000); // two placements from the start
  await createOfficer(page);
  await createStudent(page);
  await fillProfile(page, "8");
  await createRecruiter(page);
  let shortlistJob = "";
  for (const title of ["Graduate Engineer", "Data Analyst"]) {
    await postJob(page, { title });
    await requestDrive(page);
    if (title === "Data Analyst") shortlistJob = page.url();
    await approveAsOfficer(page, title);
  }
  await switchTo(page, "student");
  await applyTo(page, "Graduate Engineer");
  await applyTo(page, "Data Analyst");

  // The recruiter shortlists one of the two.
  await switchTo(page, "recruiter");
  await page.goto(shortlistJob);
  const applicant = page.getByRole("region", { name: "Applicants" }).getByRole("listitem");
  await applicant.getByRole("button", { name: "Shortlist" }).click();
  await expect(applicant.getByTestId("application-status")).toHaveText("Shortlisted");

  await switchTo(page, "officer");
  await page.getByRole("navigation").getByRole("link", { name: "Applications" }).click();
  await expect(page).toHaveURL(/\/officer\/applications$/);
  const list = page.getByRole("region", { name: "Applications at your college" });
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(2);
  await expect(list).toContainText("2 applications");
  const analyst = rows.filter({ hasText: "Data Analyst" });
  await expect(analyst).toContainText("Test Student");
  await expect(analyst).toContainText("Computer Science");
  await expect(analyst.getByTestId("application-status")).toHaveText("Shortlisted");

  // Filtering goes through the address bar, so the view can be shared or reloaded, but the page isn't loaded again.
  await page.evaluate(() => Object.assign(window, { stillHere: true }));
  const filters = page.getByRole("search", { name: "Filter applications" });
  await filters.getByRole("combobox", { name: "Status" }).selectOption("SHORTLISTED");
  await filters.getByRole("button", { name: "Filter" }).click();
  await expect(page).toHaveURL(/status=SHORTLISTED/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Data Analyst");
  await expect(list).toContainText("1 application");
  expect(await page.evaluate(() => "stillHere" in window)).toBe(true);

  await filters.getByRole("combobox", { name: "Status" }).selectOption("ACCEPTED");
  await filters.getByRole("button", { name: "Filter" }).click();
  // Once to be seen, and once to be read out.
  await expect(page.getByText("No applications match your filters.")).toHaveCount(2);

  // The page stays in place when only its filters change, so the fields must follow the address too.
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(rows).toHaveCount(2);
  await expect(filters.getByRole("combobox", { name: "Status" })).toHaveValue("");
  await page.getByRole("link", { name: "Overview" }).click();
  await page.getByRole("region", { name: "Applications by status" }).getByRole("link", { name: "Shortlisted" }).click();
  await expect(rows).toHaveCount(1);
  await expect(filters.getByRole("combobox", { name: "Status" })).toHaveValue("SHORTLISTED");
  await page.getByRole("navigation").getByRole("link", { name: "Applications" }).click();
  await expect(rows).toHaveCount(2);
  await expect(filters.getByRole("combobox", { name: "Status" })).toHaveValue("");

  // A filter that fails the rules (typed into the address bar) is explained, and all are shown.
  await page.goto("/officer/applications?status=HIRED");
  await expect(filters.getByRole("alert")).toContainText("Those filters can't be used, so all applications are shown.");
  await expect(rows).toHaveCount(2);
});

test("filtering leaves the keyboard where it is, says what was found, and can be taken back", async ({ page }) => {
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
  await switchTo(page, "officer");
  await page.goto("/officer/applications");
  const filters = page.getByRole("search", { name: "Filter applications" });
  // It is there from the start, so a screen reader reads out what it changes to.
  const found = filters.getByRole("status");
  await expect(found).toHaveText("1 application");

  const company = filters.getByLabel("Company");
  await company.fill("Nobody");
  await company.press("Enter");
  await expect(found).toHaveText("No applications match your filters.");
  await expect(company).toBeFocused();

  await company.fill("Example");
  const button = filters.getByRole("button", { name: "Filter" });
  await button.click();
  await expect(found).toHaveText("1 application");
  await expect(button).toBeFocused();

  // The fields show what the address says, whichever way the visitor got there.
  await page.goBack();
  await expect(company).toHaveValue("Nobody");
  await expect(found).toHaveText("No applications match your filters.");
  await page.goForward();
  await expect(company).toHaveValue("Example");
  await filters.getByRole("link", { name: "Clear filters" }).click();
  await expect(company).toHaveValue("");
  // The link is gone now, so the keyboard goes on from the start of the page's content.
  await expect(page.getByRole("main")).toBeFocused();
});

test("what a visitor types before the page's script has come stays in its field", async ({ page }) => {
  await createOfficer(page);
  // As on a slow connection: the page is there, and its scripts are still on their way.
  let arrive = () => {};
  const later = new Promise<void>((done) => (arrive = done));
  await page.route("**/_next/static/chunks/**", async (route) => {
    if (route.request().resourceType() === "script") await later;
    await route.continue();
  });
  await page.goto("/officer/applications", { waitUntil: "commit" });
  const company = page.getByRole("search", { name: "Filter applications" }).getByLabel("Company");
  await company.fill("Example");
  arrive();
  // The sign's menu opens only once the scripts are there.
  await expect(async () => {
    await page.getByRole("button", { name: /^Logged in as/ }).click();
    await expect(page.getByRole("group", { name: "Profile menu" })).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(company).toHaveValue("Example");
});

test("an officer whose college has no applications is told so", async ({ page }) => {
  await createOfficer(page);
  await page.getByRole("navigation").getByRole("link", { name: "Applications" }).click();
  await expect(page.getByText("No applications at your college yet.")).toHaveCount(2);
});

/**
 * Copies the visitor's one application `times` times, each to a drive for a job of its own: "Role 1", "Role 2", …
 * `copy` reads a row as JSON, puts a new id and the changed fields into it, and writes it back as another row.
 */
async function copyApplication(college: string, times: number) {
  const client = new Client({ connectionString: localSupabaseEnv().databaseUrl });
  await client.connect();
  const copy = async (table: string, id: string, changes: string, values: unknown[]) => {
    const { rows } = await client.query(
      `insert into ${table} select (jsonb_populate_record(t, jsonb_build_object('id', gen_random_uuid(), ${changes}))).*
       from ${table} t where t.id = $1 returning id`,
      [id, ...values],
    );
    return rows[0].id as string;
  };
  try {
    const { rows } = await client.query(
      `select a.id, a.drive_id, d.job_id from application a join drive d on d.id = a.drive_id
       join college c on c.id = d.college_id where c.name = $1`,
      [college],
    );
    expect(rows).toHaveLength(1);
    for (let n = 1; n <= times; n++) {
      const job = await copy("job", rows[0].job_id, "'title', $2::text", [`Role ${n}`]);
      const drive = await copy("drive", rows[0].drive_id, "'job_id', $2::uuid", [job]);
      const later = "'applied_at', t.applied_at + make_interval(mins => $3::int)";
      await copy("application", rows[0].id, `'drive_id', $2::uuid, ${later}`, [drive, n]);
    }
  } finally {
    await client.end();
  }
}

test("a long list is split into pages and can be sorted", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  // A name of its own, so that the copies are made of this visitor's application and no other.
  const college = `Sunrise College ${crypto.randomUUID().replaceAll("-", " ")}`;
  await createOfficer(page, college);
  await createStudent(page);
  await fillProfile(page);
  await createRecruiter(page);
  await postJob(page);
  await requestDrive(page, `${college}, Pune`);
  await approveAsOfficer(page, "Graduate Engineer");
  await switchTo(page, "student");
  await applyTo(page, "Graduate Engineer");
  await copyApplication(college, 21);

  await switchTo(page, "officer");
  await page.goto("/officer/applications");
  const rows = rowsOf(page);
  const titles = () => rows.getByRole("rowheader").allTextContents();
  await expect(rows).toHaveCount(20);
  await expect(page.getByRole("region", { name: "Applications at your college" })).toContainText("1 to 20 of 22");
  expect((await titles())[0]).toContain("Role 21");

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect(await axeProblems(page), scheme).toEqual([]);
  }

  const pages = page.getByRole("navigation", { name: "Pages of the list" });
  await expect(pages.getByRole("link", { name: "Previous" })).toHaveCount(0);
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2$/);
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("main").getByRole("status")).toHaveText("21 to 22 of 22 applications");
  await expect(rows.last()).toContainText("Graduate Engineer");
  await expect(pages.getByRole("link", { name: "Next" })).toHaveCount(0);

  // Sorting starts again on the first page. On a phone the headings are out of sight, and a list does it.
  if (isMobile) {
    // So their links must be gone as well: the keyboard would stop at something nobody can see.
    await expect(page.getByRole("link", { name: /^Sort by/ })).toHaveCount(0);
    await expect(page.getByRole("columnheader", { name: "Job" })).toHaveCount(1);
    await page.getByLabel("Sort by").selectOption("Job, A to Z");
    await page.getByRole("button", { name: "Filter" }).click();
  } else {
    await page.getByRole("link", { name: "Sort by Job" }).click();
    await expect(page.getByRole("columnheader", { name: "Job" })).toHaveAttribute("aria-sort", "ascending");
  }
  await expect(page).toHaveURL(/sort=job/);
  await expect(rows.first()).toContainText("Graduate Engineer");
  await expect(rows).toHaveCount(20);
  if (!isMobile) {
    await page.getByRole("link", { name: "Sort by Job" }).click();
    await expect(page.getByRole("columnheader", { name: "Job" })).toHaveAttribute("aria-sort", "descending");
    await expect(rows.first()).toContainText("Role 9");
    // Filtering keeps the order, and the order keeps the filters.
    await page.getByLabel("Job title").fill("Role 1");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(rows.first()).toContainText("Role 19");
    await page.getByRole("link", { name: "Sort by Status" }).click();
    await expect(page.getByRole("columnheader", { name: "Status" })).toHaveAttribute("aria-sort", "ascending");
    await expect(page).toHaveURL(/title=Role\+1&sort=status$/);
    await page.getByRole("link", { name: "Sort by Applied" }).click();
    await expect(page).toHaveURL(/title=Role\+1$/);
    await expect(rows).toHaveCount(11);
    // A demo has one student, so nothing would move.
    await expect(page.getByRole("link", { name: "Sort by Student" })).toHaveCount(0);
  }
});
