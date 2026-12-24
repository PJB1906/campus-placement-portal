// The rules behind `npm run check:emails`. Addresses that must fail are put together from parts, so that the check
// doesn't flag this file.
import { describe, expect, it } from "vitest";
import { linesWithEmails, KNOWN_NOT_ADDRESSES } from "../../scripts/lib/email-check";

const address = (user: string, domain: string) => [user, domain].join("@");
const REAL = address("made.up", "example.com");

describe("linesWithEmails", () => {
  it.each([
    ["the test domain", "asha@example.test"],
    ["a subdomain of it", "asha@students.example.test"],
    ["the test domain in capitals", "asha@EXAMPLE.TEST"],
    ["the test domain at the end of a sentence", "Write to asha@example.test."],
    ["a database address with a numeric host", "postgresql://postgres@127.0.0.1:5432/x"],
    ["a database address on this computer", "postgresql://postgres@localhost:5432/x"],
    ["a Prisma attribute", "id String @db.Uuid"],
    ["a pinned action", "uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1"],
    ["a package version", "npm install prisma@7.10.1"],
    ["no text at all", ""],
  ])("allows %s", (_, text) => {
    expect(linesWithEmails(text)).toEqual([]);
  });

  it.each([
    ["a plain address", REAL],
    ["a plus sign", address("made.up+tag", "example.com")],
    ["capitals", address("MADE.UP", "EXAMPLE.COM")],
    ["other alphabets", address("आशा", "उदाहरण.भारत")],
    ["JSON", `{ "email": "${REAL}" }`],
    ["a mailto link", `<a href="mailto:${REAL}">`],
    ["a link with a user part", `https://${REAL}/x`],
    ["a link's query, with the @ encoded", `https://example.test/?to=${REAL.replace("@", "%40")}&x=1`],
    ["HTML, with the @ as a code", `<p>${REAL.replace("@", "&#64;")}</p>`],
    ["JSON, with the @ as a code", `"${REAL.replace("@", "\\u0040")}"`],
    ["a domain that only starts like the test domain", address("asha", "example.test.example.com")],
    ["a domain that only ends like the test domain", address("asha", "notexample.test")],
    ["a longer ending than the test domain's", address("asha", "example.testing")],
    ["an address straight after an allowed one", address("asha@example.test", "example.com")],
    ["an address straight before an allowed one", address(REAL, "db.example.test")],
  ])("finds an address in %s", (_, text) => {
    expect(linesWithEmails(text)).toEqual([1]);
  });

  it("gives the line of each address, whatever the line endings", () => {
    expect(linesWithEmails(`one\n${REAL}\r\nthree\n${REAL} ${REAL}`)).toEqual([2, 4, 4]);
  });

  describe.each([...KNOWN_NOT_ADDRESSES])("the known match %s", (known) => {
    it("is allowed, also inside a link", () => {
      expect(linesWithEmails(`${known}\nhttps://${known}/x\n"https://example.test/${known}"`)).toEqual([]);
    });

    it("doesn't hide a real address next to it or in the same link", () => {
      expect(linesWithEmails(`${known} ${REAL}`)).toEqual([1]);
      expect(linesWithEmails(`https://example.test/${known}?to=${REAL}`)).toEqual([1]);
    });

    it("is allowed only as it stands", () => {
      expect(linesWithEmails(`x${known}`)).toEqual([1]);
      expect(linesWithEmails(`${known}.example.com`)).toEqual([1]);
    });
  });

  it("reads a long line quickly", () => {
    const started = performance.now();
    expect(linesWithEmails(`${"a".repeat(200_000)} ${REAL}`)).toEqual([1]);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
