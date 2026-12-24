/**
 * The rules behind `npm run check:emails` (scripts/check-emails.ts): which texts look like an email address that isn't
 * on the test domain. Kept free of git and file access so it can be unit-tested.
 */

/** Reserved for tests (RFC 6761), so nobody can own an address on it. */
const TEST_DOMAIN = "example.test";

/**
 * Texts in this repo that look like an address and aren't one. Each is allowed only exactly as written here, so a real
 * address in the same link or file is still found.
 */
export const KNOWN_NOT_ADDRESSES: ReadonlySet<string> = new Set([
  // The name of the PDF that NIT Delhi submitted to NIRF, in the link to it.
  "NIRF-DATA-2024@nitdelhi4150d3f8-7c55-48f7-aa4c-d5772b99eafd.pdf",
  // Made-up user parts of web and database links, in the tests that such links are refused or hidden.
  "pw@db.abcdefgh.supabase.co",
  "pw@www.openml.org",
  "user@www.openml.org",
  "token123@host.local",
]);

// The part before the @, then a domain with at least one dot and an ending made of letters, in any alphabet. The
// domain is only looked at, not used up, so an address that starts inside the domain of another one is found too.
// The first group keeps long lines fast: a match can only start where the part before the @ starts.
const ADDRESS =
  /(?<![\p{L}\p{M}\p{N}._%+-])([\p{L}\p{M}\p{N}._%+-]+)@(?=((?:[\p{L}\p{M}\p{N}-]+\.)+[\p{L}\p{M}]{2,}))/gu;

// The @ as it can be written in a link, in HTML and in JSON.
const ENCODED_AT = /%40|&#64;|\\u0040/gi;

function isAllowed(user: string, domain: string): boolean {
  const d = domain.toLowerCase();
  return d === TEST_DOMAIN || d.endsWith(`.${TEST_DOMAIN}`) || KNOWN_NOT_ADDRESSES.has(`${user}@${domain}`);
}

/** The line of each address found, and nothing of the address itself, because the repo's CI logs are public. */
export function linesWithEmails(text: string): number[] {
  const found: number[] = [];
  for (const [index, line] of text.split("\n").entries()) {
    for (const [, user = "", domain = ""] of line.replace(ENCODED_AT, "@").matchAll(ADDRESS)) {
      if (!isAllowed(user, domain)) found.push(index + 1);
    }
  }
  return found;
}
