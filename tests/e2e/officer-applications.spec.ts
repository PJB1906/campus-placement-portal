// The officer's view of every application at their college (PR 5.2), against the local Supabase
// stack. All steps go through the real forms. All names are synthetic.
import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";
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
  await expect(page.getByRole("main")).toContainText("No applications match your filters.");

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

test("an officer whose college has no applications is told so", async ({ page }) => {
  await createOfficer(page);
  await page.getByRole("navigation").getByRole("link", { name: "Applications" }).click();
  await expect(page.getByRole("main")).toContainText("No applications at your college yet.");
});

/** Copies the visitor's one application `times` times, each to a drive for a job of its own: "Role 1", "Role 2", … */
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

test("a long list is split into pages and can be sorted by each column", async ({ page, isMobile }) => {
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

  const pages = page.getByRole("navigation", { name: "Pages of the list" });
  await expect(pages.getByRole("link", { name: "Previous" })).toHaveCount(0);
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2$/);
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toContainText("Graduate Engineer");
  await expect(pages.getByRole("link", { name: "Next" })).toHaveCount(0);

  // Sorting starts again on the first page. On a phone the headings are out of sight, and a list does it.
  if (isMobile) {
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
    await page.getByRole("link", { name: "Sort by Applied" }).click();
    await expect(page).toHaveURL(/title=Role\+1$/);
    await expect(rows).toHaveCount(11);
  }
});
