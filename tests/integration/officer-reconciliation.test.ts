// The officer's reconciliation page (PR 6.2, D21): the checks run within the officer's own world only,
// through the app's database client. Records reach each status through the real functions; defects are
// planted straight in the database and put back. All data is synthetic.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "@/lib/db";
import { gradYearRange, todayInIndia } from "@/lib/validation";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { drive as makeDrive, visitor as makeVisitor, type Visitor } from "./helpers/demo-world";

const { changeStage, makeOffer } = await import("@/lib/demo/applications");
const { saveStudentDetail } = await import("@/lib/demo/students");
const { acceptOffer, applyToDrive, declineOffer } = await import("@/lib/demo/student-applications");
const { worldReconciliation } = await import("@/lib/reconciliation");

let db: ThrowawayDatabase;
let prisma: PrismaClient;

const PROFILE = { branch: "CSE", gradYear: gradYearRange().from + 1, cgpa: 8, skills: ["Python"] };

/** A world whose student has a shortlisted application; returns the visitor and the application id. */
async function world(): Promise<{ v: Visitor; app: string }> {
  const v = await makeVisitor(prisma);
  await saveStudentDetail(prisma, v.STUDENT, PROFILE);
  const driveId = await makeDrive(prisma, v);
  await applyToDrive(prisma, v.STUDENT, { driveId });
  const { id } = await prisma.application.findUniqueOrThrow({
    where: { driveId_studentId: { driveId, studentId: v.STUDENT.profileId } },
  });
  await changeStage(prisma, v.RECRUITER, { applicationId: id, to: "SHORTLISTED" });
  return { v, app: id };
}

/** Plants a status changed without its event, runs `check`, then puts the status back. */
async function withBrokenStatus<T>(app: string, check: () => Promise<T>): Promise<T> {
  await db.client.query(`update application set status = 'APPLIED' where id = $1`, [app]);
  try {
    return await check();
  } finally {
    await db.client.query(`update application set status = 'SHORTLISTED' where id = $1`, [app]);
  }
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

describe("the officer's reconciliation", () => {
  it("passes on records made through the app", async () => {
    const { v } = await world();
    expect(await worldReconciliation(prisma, v.OFFICER)).toEqual([]);
  });

  it.each(["accepted", "declined"] as const)(
    "passes every check after an offer is %s through the app",
    async (answer) => {
      const { v, app } = await world();
      const joiningDate = new Date(Date.parse(todayInIndia()) + 60 * 86_400_000).toISOString().slice(0, 10);
      await changeStage(prisma, v.RECRUITER, { applicationId: app, to: "INTERVIEWED" });
      await makeOffer(prisma, v.RECRUITER, { applicationId: app, offerPackage: 700000, joiningDate });
      const respond = answer === "accepted" ? acceptOffer : declineOffer;
      await respond(prisma, v.STUDENT, { applicationId: app });
      expect(await worldReconciliation(prisma, v.OFFICER)).toEqual([]);
    },
  );

  it("reports a problem in the officer's world, with ids and a readable message only", async () => {
    const { v, app } = await world();
    const problems = await withBrokenStatus(app, () => worldReconciliation(prisma, v.OFFICER));
    expect(problems).toEqual([
      {
        check_name: "status_differs_from_latest_event",
        entity_id: app,
        detail: "application is APPLIED but its latest event says SHORTLISTED",
      },
    ]);
    expect(JSON.stringify(problems)).not.toMatch(/Test Student|Example Labs|@/);
  });

  it("shows each officer their own world's problems and no other's", async () => {
    const mine = await world();
    const theirs = await world();
    const seen = await withBrokenStatus(mine.app, () =>
      withBrokenStatus(theirs.app, async () => [
        await worldReconciliation(prisma, mine.v.OFFICER),
        await worldReconciliation(prisma, theirs.v.OFFICER),
      ]),
    );
    expect(seen.map((problems) => problems?.map((p) => p.entity_id))).toEqual([[mine.app], [theirs.app]]);
  });

  it.each(["STUDENT", "RECRUITER"] as const)("is null for the same world's %s", async (role) => {
    const { v } = await world();
    expect(await worldReconciliation(prisma, v[role])).toBeNull();
  });
});
