/**
 * Fails if a file in git holds something that looks like an email address outside example.test: npm run check:emails
 * The rules are in scripts/lib/email-check.ts. It prints the file and the line, never the address.
 *
 * It can't read pictures, so those are left out, and so is package-lock.json, which npm writes. Any other file that
 * can't be read as UTF-8 text fails, so that it isn't left out without anyone noticing.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { linesWithEmails } from "./lib/email-check";

const NOT_READ = /\.(png|ico|jpg|webp)$|^package-lock\.json$/;
/** A NUL, or the character that stands for bytes that aren't UTF-8. */
const NOT_TEXT = /[\0\uFFFD]/;

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const problems: string[] = [];
let read = 0;

for (const [index, file] of files.entries()) {
  if (linesWithEmails(file).length > 0) {
    // The name itself holds the address, so it isn't printed.
    problems.push(`file number ${index + 1} of "git ls-files": its name looks like an email address: ***@***`);
    continue;
  }
  if (NOT_READ.test(file)) continue;
  const text = readFileSync(file, "utf8");
  read++;
  if (NOT_TEXT.test(text)) problems.push(`${file}: not UTF-8 text, so it can't be checked.`);
  for (const line of linesWithEmails(text)) problems.push(`${file}:${line} looks like an email address: ***@***`);
}

for (const problem of problems) console.log(`FAIL ${problem}`);
if (problems.length > 0) {
  console.log("Use made-up addresses on example.test. If it isn't an address, see scripts/lib/email-check.ts.");
  process.exitCode = 1;
} else {
  console.log(`ok   ${read} files checked, no email address outside example.test.`);
}
