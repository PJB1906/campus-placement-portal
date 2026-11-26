/**
 * Input rules for every form. Values are trimmed, length-limited and restricted to letters (any
 * language), digits and the punctuation real names use, so no markup, links or email addresses
 * can be stored. Every server action parses its input with one of the form schemas below.
 */
import { z } from "zod";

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

// Forms.
export const OfficerOnboarding = z.object({
  fullName: DisplayNameInput,
  collegeName: CollegeNameInput,
  city: CityInput,
});
export const RecruiterOnboarding = z.object({
  fullName: DisplayNameInput,
  companyName: CompanyNameInput,
  industry: IndustryInput,
});
export const StudentOnboarding = z.object({
  fullName: DisplayNameInput,
  collegeId: z.uuid("Choose a college."),
});
export const SwitchRole = z.object({ role: RoleInput });
export const DisplayNameUpdate = z.object({ fullName: DisplayNameInput });
export const CollegeUpdate = z.object({ name: CollegeNameInput, city: CityInput });
export const CompanyUpdate = z.object({ name: CompanyNameInput, industry: IndustryInput });
