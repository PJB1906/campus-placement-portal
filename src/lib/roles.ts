/** The names of the three roles. No server code here, so components that run in the browser can use them too. */
import type { Role } from "@/generated/prisma/enums";

/** Inside a sentence or on a button: "Log in as officer". */
export const ROLE_LABEL: Record<Role, string> = { STUDENT: "student", RECRUITER: "recruiter", OFFICER: "officer" };

/** As a heading. */
export const ROLE_TITLE: Record<Role, string> = {
  STUDENT: "Student",
  RECRUITER: "Recruiter",
  OFFICER: "Placement officer",
};

/** Officer first: a student needs a college, which the officer role creates. */
export const ROLE_ORDER: Role[] = ["OFFICER", "RECRUITER", "STUDENT"];

/** What the role is for, on the home page and the login pages. */
export const ROLE_ABOUT: Record<Role, string> = {
  STUDENT: "Looks for a job: fills in a profile, applies to drives and answers offers.",
  RECRUITER: "Hires for a company: posts jobs, asks colleges for a drive and makes offers.",
  OFFICER: "Runs placements at a college: approves drives, follows applications and reads the reports.",
};
