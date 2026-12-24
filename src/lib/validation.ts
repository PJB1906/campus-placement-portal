/**
 * Input rules for every form. Values are trimmed, length-limited and restricted to letters (any
 * language), digits and the punctuation real names use, so no markup, links or email addresses
 * can be stored. Every server action parses its input with one of the form schemas below.
 */
import { z } from "zod";
import type { ApplicationStatus } from "@/generated/prisma/enums";
import { BRANCHES } from "@/lib/branches";

const LETTERS_DIGITS = "\\p{L}\\p{M}\\p{N}";

function text(min: number, max: number, allowed: string, what: string) {
  return z
    .string()
    .trim()
    .min(min, `Use at least ${min} characters.`)
    .max(max, `Use at most ${max} characters.`)
    .regex(new RegExp(`^[${allowed}]+$`, "u"), `${what} can only use letters, numbers and simple punctuation.`)
    .transform((value) => value.replace(/ {2,}/g, " "));
}

export const DisplayNameInput = text(2, 60, `${LETTERS_DIGITS} .'\\-`, "A name");
export const CollegeNameInput = text(3, 100, `${LETTERS_DIGITS} .,'&()\\-`, "A college name");
export const CompanyNameInput = text(3, 100, `${LETTERS_DIGITS} .,'&()\\-`, "A company name");
export const CityInput = text(2, 60, `\\p{L}\\p{M} .'\\-`, "A city");
/** Optional: an empty field means "not given". */
export const IndustryInput = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  text(2, 60, `${LETTERS_DIGITS} .,&/'\\-`, "An industry").optional(),
);

export const RoleInput = z.enum(["STUDENT", "RECRUITER", "OFFICER"]);

// The role logins (D25): a first login creates the role, a later one names it.
export const OfficerFirstLogin = z.object({
  fullName: DisplayNameInput,
  collegeName: CollegeNameInput,
  city: CityInput,
});
export const RecruiterFirstLogin = z.object({
  fullName: DisplayNameInput,
  companyName: CompanyNameInput,
  industry: IndustryInput,
});
export const StudentFirstLogin = z.object({
  fullName: DisplayNameInput,
  collegeId: z.uuid("Choose a college."),
});
export const LoginInput = z.object({ role: RoleInput });

/**
 * Ending a demo can't be undone, so it must be confirmed. The window that asks sends `confirm`, here and in the other
 * steps of this kind (src/components/confirm-form.tsx).
 */
export const EndDemoInput = z.object({
  confirm: z.literal("on", "Please confirm that you want to end this demo."),
});

// Settings.
/** Every role has a name of its own, so the form says which role it is for. */
export const DisplayNameUpdate = z.object({ role: RoleInput, fullName: DisplayNameInput });
export const CollegeUpdate = z.object({ name: CollegeNameInput, city: CityInput });
export const CompanyUpdate = z.object({ name: CompanyNameInput, industry: IndustryInput });

// Jobs and drive requests (Phase 3).
const unique = <T>(items: T[]): T[] => [...new Set(items)];

export const JobTitleInput = text(3, 100, `${LETTERS_DIGITS} .,'&()/+#:\-`, "A job title");
export const LocationInput = text(2, 100, `${LETTERS_DIGITS} .,'()/\-`, "A location");

/** Free text with line breaks; no control or invisible formatting characters (e.g. text-direction overrides). */
export const JobDescriptionInput = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n") : v),
  z
    .string()
    .trim()
    .min(10, "Use at least 10 characters.")
    .max(2000, "Use at most 2000 characters.")
    // Zero-width joiners (U+200C, U+200D) stay allowed: Indic scripts need them.
    .refine((v) => !/(?![\n\t‌‍])[\p{Cc}\p{Cf}]/u.test(v), "Remove control or invisible characters."),
);

/** Rupees per year, whole numbers, up to 10 crore. An empty field means "not entered", not zero. */
const PackageInput = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.coerce
    .number("Enter an amount in rupees.")
    .int("Use whole rupees.")
    .positive("Enter an amount above zero.")
    .max(100_000_000, "Use at most 10 crore rupees."),
);

/** 0 to 10 with at most two decimals; an empty field means no minimum. */
const MinCgpaInput = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? 0 : v),
  z.coerce
    .number("Enter a CGPA.")
    .min(0, "Use 0 to 10.")
    .max(10, "Use 0 to 10.")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use at most two decimals."),
);

/** Codes from the fixed list; none ticked means every branch is eligible. */
const BranchesInput = z
  .array(z.enum(BRANCHES, "Choose branches from the list."))
  .max(BRANCHES.length)
  .default([])
  .transform(unique);

const JobFields = z.object({
  title: JobTitleInput,
  description: JobDescriptionInput,
  location: LocationInput,
  minPackage: PackageInput,
  maxPackage: PackageInput,
  minCgpa: MinCgpaInput,
  branches: BranchesInput,
});
/** The maximum package may not be below the minimum. */
function withPackageOrder<T extends z.ZodType<{ minPackage: number; maxPackage: number }>>(schema: T) {
  return schema.refine((v) => v.minPackage <= v.maxPackage, {
    message: "The maximum package must be at least the minimum.",
    path: ["maxPackage"],
  });
}

export const JobInput = withPackageOrder(JobFields);
export const JobUpdate = withPackageOrder(JobFields.extend({ jobId: z.uuid("Unknown job.") }));
/** Deleting a job can't be undone, so it must be confirmed. */
export const JobDelete = z.object({
  jobId: z.uuid("Unknown job."),
  confirm: z.literal("on", "Please confirm that you want to delete this job."),
});
// Stage changes and offers (PR 3.2).

/** A moment's date in India as YYYY-MM-DD: the demo's colleges and companies are Indian. */
export function dateInIndia(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);
}

/** Today's date in India as YYYY-MM-DD. */
export function todayInIndia(now = new Date()): string {
  return dateInIndia(now);
}

/** A date without a time, which the database gives as midnight UTC, as YYYY-MM-DD. */
export function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The same date one year later; 29 February becomes 1 March. */
export function addYear(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return dateOnly(new Date(Date.UTC(y + 1, m - 1, d)));
}

/** A recruiter's stage moves; the move to "offered" goes through OfferInput, with the offer. */
export const StageChange = z
  .object({
    applicationId: z.uuid("Unknown application."),
    to: z.enum(["SHORTLISTED", "INTERVIEWED", "REJECTED"], "Choose a stage."),
    /** A rejection can't be undone, so it must be confirmed. */
    confirm: z.literal("on").optional(),
  })
  .refine((v) => v.to !== "REJECTED" || v.confirm === "on", {
    message: "Please confirm that you want to reject this applicant.",
    path: ["confirm"],
  });

/** A real calendar date written YYYY-MM-DD (so not 2027-02-30). */
function isCalendarDate(v: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** From today up to 12 months ahead (owner decision, Phase 3). Compared as YYYY-MM-DD strings. */
const JoiningDateInput = z
  .string("Enter a date.")
  .refine(isCalendarDate, { message: "Enter a date.", abort: true })
  .refine((v) => v >= todayInIndia(), "Choose a date from today on.")
  .refine((v) => v <= addYear(todayInIndia()), "Choose a date within the next 12 months.");

/** The package's range check needs the job, so it happens in the domain code. */
export const OfferInput = z.object({
  applicationId: z.uuid("Unknown application."),
  offerPackage: PackageInput,
  joiningDate: JoiningDateInput,
});

// The officer's drive requests (PR 5.1, D20).

export const ApproveDriveInput = z.object({ driveId: z.uuid("Unknown drive.") });

/** Rejecting can't be undone (the recruiter may request again), so it must be confirmed. */
export const RejectDriveInput = z.object({
  driveId: z.uuid("Unknown drive."),
  confirm: z.literal("on", "Please confirm that you want to reject this drive request."),
});

/** Closing can't be undone: students can't apply any more. */
export const CloseDriveInput = z.object({
  driveId: z.uuid("Unknown drive."),
  confirm: z.literal("on", "Please confirm that you want to close this drive."),
});

/** A drive date in the same window as a joining date; an empty field clears it. */
export const DriveDateInput = z.object({
  driveId: z.uuid("Unknown drive."),
  driveDate: z.preprocess((v) => (v === "" ? null : v), JoiningDateInput.nullable()),
});

// Student profile and drive filters (Phase 4, D18).

/** Graduation years a student may choose: last year to four years ahead, by India's calendar. */
export function gradYearRange(now = new Date()): { from: number; to: number } {
  const year = Number(todayInIndia(now).slice(0, 4));
  return { from: year - 1, to: year + 4 };
}

/**
 * A four-digit year. Whether it is in today's range is checked by the server code, which keeps a
 * saved year that has since left the range when the student doesn't change it (D18).
 */
const GradYearInput = z.unknown().transform((v, ctx) => {
  const year = typeof v === "string" && /^\d{4}$/.test(v.trim()) ? Number(v) : typeof v === "number" ? v : NaN;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    ctx.addIssue({ code: "custom", message: "Choose a graduation year." });
    return z.NEVER;
  }
  return year;
});

const CgpaInput = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.coerce
    .number("Enter your CGPA.")
    .min(0, "Use 0 to 10.")
    .max(10, "Use 0 to 10.")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use at most two decimals."),
);

const SkillInput = text(2, 30, `${LETTERS_DIGITS} +#./\\-`, "A skill");

/** Entered comma-separated; empty entries and repeats (ignoring case) are dropped before counting. */
const SkillsInput = z.preprocess(
  (v) => {
    if (typeof v !== "string") return v;
    const skills = v
      .split(",")
      .map((s) => s.trim().replace(/ {2,}/g, " "))
      .filter(Boolean);
    return skills.filter((s, i) => skills.findIndex((t) => t.toLowerCase() === s.toLowerCase()) === i);
  },
  z.array(SkillInput, "List your skills, or leave the box empty.").max(10, "List at most 10 skills."),
);

export const StudentDetailInput = z.object({
  branch: z.enum(BRANCHES, "Choose your branch."),
  gradYear: GradYearInput,
  cgpa: CgpaInput,
  skills: SkillsInput,
});

/** Search filters from the address bar: the first value of each, empty meaning "no filter". */
const firstValue = (v: unknown) => {
  const value = Array.isArray(v) ? v[0] : v;
  return typeof value === "string" && value.trim() === "" ? undefined : value;
};
const FilterText = z.preprocess(firstValue, text(1, 60, `${LETTERS_DIGITS} .,'&()/+#:\\-`, "A filter").optional());

export const DriveFilters = z.object({
  title: FilterText,
  location: FilterText,
  minPackage: z.preprocess(firstValue, PackageInput.optional()),
});

/** Every application status, in the order of the state machine, for the officer's filter (PR 5.2). */
export const APPLICATION_STATUSES = [
  "APPLIED",
  "SHORTLISTED",
  "INTERVIEWED",
  "OFFERED",
  "ACCEPTED",
  "DECLINED",
  "REJECTED",
  "WITHDRAWN",
] as const satisfies readonly ApplicationStatus[];

/** The officer's applications table filters (PR 5.2), from the address bar like DriveFilters. */
export const ApplicationFilters = z.object({
  status: z.preprocess(firstValue, z.enum(APPLICATION_STATUSES).optional()),
  company: FilterText,
  title: FilterText,
  branch: z.preprocess(firstValue, z.enum(BRANCHES).optional()),
});
export type ApplicationFilterValues = z.infer<typeof ApplicationFilters>;

/** What the officer's list can be sorted by. A minus turns the order round: "-applied" shows the newest first. */
export const APPLICATION_SORTS = [
  "-applied",
  "applied",
  "student",
  "-student",
  "job",
  "-job",
  "-cgpa",
  "cgpa",
  "status",
  "-status",
] as const;
export type ApplicationSort = (typeof APPLICATION_SORTS)[number];

/** Everything the address of that list can say. An order or a page that doesn't exist is simply the usual one. */
export const ApplicationListInput = ApplicationFilters.extend({
  sort: z.preprocess(firstValue, z.enum(APPLICATION_SORTS)).catch("-applied"),
  page: z.preprocess(firstValue, z.coerce.number().int().min(1).max(100_000)).catch(1),
});

// Applying and withdrawing (PR 4.2).
export const ApplyInput = z.object({ driveId: z.uuid("Unknown drive.") });

/** Withdrawing can't be undone (the student can't apply to that drive again), so it must be confirmed. */
export const WithdrawInput = z.object({
  applicationId: z.uuid("Unknown application."),
  confirm: z.literal("on", "Please confirm that you want to withdraw."),
});

/** Answering an offer can't be undone (accepting also ends applying, D18), so it must be confirmed. */
export const AcceptOfferInput = z.object({
  applicationId: z.uuid("Unknown application."),
  confirm: z.literal("on", "Please confirm that you want to accept this offer."),
});

export const DeclineOfferInput = z.object({
  applicationId: z.uuid("Unknown application."),
  confirm: z.literal("on", "Please confirm that you want to decline this offer."),
});

export const DriveRequest = z.object({
  jobId: z.uuid("Unknown job."),
  collegeIds: z
    .array(z.uuid("Choose a college from the list."))
    .min(1, "Choose at least one college.")
    .max(20, "Choose at most 20 colleges.")
    .transform(unique),
});
