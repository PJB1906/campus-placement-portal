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

/** What a visitor does in the role, step by step. */
export const ROLE_DOES: Record<Role, string[]> = {
  STUDENT: [
    "Fill in your branch, CGPA and skills",
    "Apply to the drives you qualify for",
    "Follow each application and answer the offers",
  ],
  RECRUITER: [
    "Post a job with its package and rules",
    "Request a drive at a college",
    "Shortlist, interview and make offers",
  ],
  OFFICER: [
    "Approve or reject the drives recruiters request",
    "Follow every application at your college",
    "Read the placement report, or download it",
  ],
};

/** What the role is for, on the login pages. */
export const ROLE_ABOUT: Record<Role, string> = {
  STUDENT: "Looks for a job: fills in a profile, applies to drives and answers offers.",
  RECRUITER: "Hires for a company: posts jobs, asks colleges for a drive and makes offers.",
  OFFICER: "Runs placements at a college: approves drives, follows applications and reads the reports.",
};
