// The real exported server actions (src/app/actions/settings.ts), called the way a form calls them,
// as every role. Only the request plumbing is replaced: getActor (normally cookies + verified
// claims) returns the profile under test, getPrisma returns the test database, refresh() is a no-op.
// Proves each action is bound to the right permission and handler, and refuses other roles.
// All people, colleges and companies below are synthetic.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import type { Actor } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";

const current = vi.hoisted(() => ({ prisma: null as unknown, actor: null as unknown }));

vi.mock("@/lib/auth/actor", () => ({ getActor: async () => current.actor }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getPrisma: () => current.prisma,
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));

const { saveCollege, saveCompany, saveDisplayName } = await import("@/app/actions/settings");
const { createOfficer, createRecruiter, createStudent, listWorldColleges, loadActor } =
  await import("@/lib/demo/world");

let db: ThrowawayDatabase;
let prisma: PrismaClient;
const visitor = randomUUID();
const actors = {} as Record<Role, Actor>;
const IDLE = { status: "idle" } as const;
const REFUSED = { status: "error", message: "Your current role can't do that." };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

async function snapshot() {
  return {
    colleges: await prisma.college.findMany({ where: { ownerAuthUserId: visitor }, orderBy: { id: "asc" } }),
    companies: await prisma.company.findMany({ where: { ownerAuthUserId: visitor }, orderBy: { id: "asc" } }),
    profiles: await prisma.profile.findMany({ where: { authUserId: visitor }, orderBy: { id: "asc" } }),
  };
}

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  current.prisma = prisma;
  await createOfficer(prisma, visitor, { fullName: "Test Officer", collegeName: "Sunrise College", city: "Pune" });
  await createRecruiter(prisma, visitor, { fullName: "Test Recruiter", companyName: "Example Labs" });
  const [college] = await listWorldColleges(prisma, visitor);
  await createStudent(prisma, visitor, { fullName: "Test Student", collegeId: college!.id });
  for (const role of ["STUDENT", "RECRUITER", "OFFICER"] as const)
    actors[role] = (await loadActor(prisma, visitor, role))!;
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

beforeEach(() => {
  current.actor = null;
});

const CASES = [
  { action: "saveCollege", run: saveCollege, allowed: ["OFFICER"], fields: { name: "Renamed College", city: "Goa" } },
  { action: "saveCompany", run: saveCompany, allowed: ["RECRUITER"], fields: { name: "Renamed Labs", industry: "" } },
  {
    action: "saveDisplayName",
    run: saveDisplayName,
    allowed: ["STUDENT", "RECRUITER", "OFFICER"],
    fields: { fullName: "Renamed Person" },
  },
] as const;

describe.each(CASES)("$action", ({ run, allowed, fields }) => {
  const refusedRoles = (["STUDENT", "RECRUITER", "OFFICER"] as const).filter(
    (r) => !(allowed as readonly Role[]).includes(r),
  );

  if (refusedRoles.length > 0) {
    it.each(refusedRoles)("refuses %s and changes nothing", async (role) => {
      current.actor = actors[role];
      const before = await snapshot();
      expect(await run(IDLE, form(fields))).toEqual(REFUSED);
      expect(await snapshot()).toEqual(before);
    });
  }

  it("refuses a visitor with no active role", async () => {
    const before = await snapshot();
    const result = await run(IDLE, form(fields));
    expect(result.status).toBe("error");
    expect(await snapshot()).toEqual(before);
  });

  it.each(allowed)("lets %s run it", async (role) => {
    current.actor = actors[role];
    // Only the display name's form says which role it is for; the other two actions don't look at it.
    expect((await run(IDLE, form({ ...fields, role }))).status).toBe("ok");
  });
});

it("saves exactly what the allowed role submitted", async () => {
  const after = await snapshot();
  expect(after.colleges.map((c) => [c.name, c.city])).toEqual([["Renamed College", "Goa"]]);
  expect(after.companies.map((c) => [c.name, c.industry])).toEqual([["Renamed Labs", null]]);
  expect(new Set(after.profiles.map((p) => p.fullName))).toEqual(new Set(["Renamed Person"]));
});
