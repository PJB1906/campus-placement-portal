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
