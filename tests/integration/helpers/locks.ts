// Helpers for lock tests: hold a transaction open, then check that another change waits for it.
// They poll pg_stat_activity instead of sleeping for a fixed time. It counts every session of the
// test database waiting for a lock, so they assume the tests in a file run one at a time (the default).
import type { Client } from "pg";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Settles to the error, or to "done", so a pending promise can't become an unhandled rejection. */
export const outcome = (promise: Promise<unknown>) =>
  promise.then(
    () => "done",
    (err: unknown) => err,
  );

/**
 * Runs `work` in a transaction and keeps it open, holding its locks, until `release()`. Stands in
 * for another request that is midway through its own change.
 */
export function holdOpen(prisma: PrismaClient, work: (tx: Prisma.TransactionClient) => Promise<void>) {
  let release!: () => void;
  let held!: () => void;
  const isHeld = new Promise<void>((resolve) => (held = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  const done = prisma.$transaction(
    async (tx) => {
      await work(tx);
      held();
      await released;
    },
    { timeout: 20_000 },
  );
  return { isHeld, release, done };
}

/**
 * Waits until `settles` has settled or `sessions` sessions of this test database are waiting for a lock. The
 * test then releases the held lock only once the change is either stuck behind it or already done
 * (which, on correct code, the test then catches).
 */
export async function untilWaitingOrDone(client: Client, settles: Promise<unknown>, sessions = 1): Promise<void> {
  let done = false;
  void settles.then(() => (done = true));
  for (let i = 0; i < 500 && !done; i++) {
    const { rows } = await client.query<{ n: number }>(
      `select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if (rows[0]!.n >= sessions) return;
    await pause(20);
  }
  if (!done) throw new Error("the change neither finished nor waited for a lock within 10 seconds");
}
