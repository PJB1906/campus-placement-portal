// The reconciliation query must only ever read: one statement, a SELECT, no data-changing words.
import { describe, expect, it } from "vitest";
import { CHECK_TITLES, RECONCILIATION_SQL } from "@/lib/reconciliation-sql";
import { splitStatements } from "../../scripts/lib/destructive-sql";

describe("RECONCILIATION_SQL", () => {
  it("is a single read-only statement", () => {
    const statements = splitStatements(RECONCILIATION_SQL);
    expect(statements).toHaveLength(1);
    const code = statements[0]?.code ?? "";
    expect(code).toMatch(/^with\b/i);
    expect(code).not.toMatch(/\b(insert|update|delete|merge|drop|alter|create|truncate|grant|revoke|copy|call)\b/i);
  });

  it("names the checks that exist today", () => {
    for (const name of [
      "accepted_offer_without_accepted_application",
      "accepted_application_without_accepted_offer",
      "offer_on_withdrawn_or_rejected_application",
      "offered_application_without_offer",
      "status_differs_from_latest_event",
      "placed_count_differs",
      "declined_offer_without_declined_application",
      "declined_application_without_declined_offer",
    ]) {
      expect(RECONCILIATION_SQL).toContain(`'${name}'`);
    }
  });

  it("has a plain-words title for every check it can report", () => {
    const names = [...RECONCILIATION_SQL.matchAll(/select '([a-z_]+)'/g)].map((m) => m[1]).sort();
    expect(names).toHaveLength(8);
    expect(Object.keys(CHECK_TITLES).sort()).toEqual(names);
  });

  it("takes the world as its only parameter, so one query serves the whole database and one world", () => {
    expect([...RECONCILIATION_SQL.matchAll(/\$(\d+)/g)].map((m) => m[1])).toEqual(expect.arrayContaining(["1"]));
    expect(RECONCILIATION_SQL).not.toMatch(/\$[2-9]/);
  });
});
