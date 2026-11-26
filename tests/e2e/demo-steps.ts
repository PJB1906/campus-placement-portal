// Shared e2e steps: start a demo and create roles through the real onboarding forms.
// All names are synthetic.
import { expect, type Page } from "@playwright/test";

export async function startDemo(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

export async function createOfficer(page: Page, college = "Sunrise College") {
  const section = page.getByRole("region", { name: "Placement officer" });
  await section.getByLabel("Your display name").fill("Test Officer");
  await section.getByLabel("College name").fill(college);
  await section.getByLabel("City").fill("Pune");
  await section.getByRole("button", { name: "Create officer role" }).click();
  await expect(page).toHaveURL(/\/officer$/);
}

export async function createStudent(page: Page) {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Student" });
  await section.getByLabel("Your display name").fill("Test Student");
  await section.getByRole("button", { name: "Create student role" }).click();
  await expect(page).toHaveURL(/\/student$/);
}

export async function createRecruiter(page: Page) {
  await page.goto("/onboarding");
  const section = page.getByRole("region", { name: "Recruiter" });
  await section.getByLabel("Your display name").fill("Test Recruiter");
  await section.getByLabel("Company name").fill("Example Labs");
  await section.getByRole("button", { name: "Create recruiter role" }).click();
  await expect(page).toHaveURL(/\/recruiter$/);
}
