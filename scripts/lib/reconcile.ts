/** Runs sql/reconciliation.sql and returns the problems found (empty when consistent). */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Client } from "pg";

export type ReconciliationProblem = { check_name: string; entity_id: string; detail: string };

const SQL_PATH = join(process.cwd(), "sql", "reconciliation.sql");

export async function runReconciliation(client: Client): Promise<ReconciliationProblem[]> {
  const res = await client.query<ReconciliationProblem>(readFileSync(SQL_PATH, "utf8"));
  return res.rows;
}
