// The reconciliation query must only ever read: one statement, a SELECT, no data-changing words.
import { describe, expect, it } from "vitest";
import { RECONCILIATION_SQL } from "../../scripts/lib/reconcile";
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
    ]) {
      expect(RECONCILIATION_SQL).toContain(`'${name}'`);
    }
    expect(RECONCILIATION_SQL).not.toContain("placed_count_mismatch");
  });
});
