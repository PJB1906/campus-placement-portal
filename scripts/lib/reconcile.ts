/**
 * Runs the reconciliation checks (src/lib/reconciliation-sql.ts, where each check is described) with
 * a plain pg client: over the whole database by default (tests, seed), or within one world.
 */
import type { Client, QueryConfig } from "pg";
import { RECONCILIATION_SQL, type ReconciliationProblem } from "../../src/lib/reconciliation-sql";

export { RECONCILIATION_SQL, type ReconciliationProblem };

export async function runReconciliation(client: Client, world: string | null = null): Promise<ReconciliationProblem[]> {
  // pg supports queryMode at runtime; @types/pg does not declare it yet. Extended mode = one statement only.
  const config = { text: RECONCILIATION_SQL, values: [world], queryMode: "extended" } as QueryConfig;
  const res = await client.query<ReconciliationProblem>(config);
  return res.rows;
}
