/**
 * The officer's reconciliation page (PR 6.2, D21): every check, within the officer's own world only
 * (D16). The SQL is a fixed text with the world as its one bound parameter.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import type { Actor } from "@/lib/auth/action-core";
import { RECONCILIATION_SQL, type ReconciliationProblem } from "@/lib/reconciliation-sql";

/** The problems in the officer's world, or null for any other role. */
export async function worldReconciliation(db: PrismaClient, actor: Actor): Promise<ReconciliationProblem[] | null> {
  if (actor.role !== "OFFICER") return null;
  // "Unsafe" only in name: the text is a constant, and the world is sent as a bound value ($1).
  return db.$queryRawUnsafe<ReconciliationProblem[]>(RECONCILIATION_SQL, actor.authUserId);
}
