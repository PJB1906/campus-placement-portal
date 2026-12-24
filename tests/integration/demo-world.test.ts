// Private demo worlds (D16): profiles per role, colleges and companies owned by one visitor, and the
// role checks of the server actions, against a database built from the real migrations.
// All people, colleges and companies below are synthetic.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { DomainError, executeAction } from "@/lib/auth/action-core";
import { createPrismaClient } from "@/lib/db";
import { CollegeUpdate, CompanyUpdate, DisplayNameUpdate } from "@/lib/validation";
import {
  createOfficer,
  createRecruiter,
  createStudent,
  listPersonas,
  listWorldColleges,
  loadActor,
  updateCollege,
  updateCompany,
  updateDisplayName,
} from "@/lib/demo/world";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { expectPgError, migratedDatabase } from "./helpers/db";

let db: ThrowawayDatabase;
let prisma: PrismaClient;
let realCollegeId = "";

const alice = randomUUID(); // one visitor
const bala = randomUUID(); // another visitor

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
  const res = await db.client.query<{ id: string }>(
    `insert into college (name, city, kind) values ('Example Benchmark Institute', 'Chennai', 'BENCHMARK') returning id`,
  );
  realCollegeId = res.rows[0]!.id;
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

async function expectDomainError(promise: Promise<unknown>, message: RegExp) {
  await expect(promise).rejects.toBeInstanceOf(DomainError);
  await expect(promise).rejects.toThrow(message);
}

describe("creating a role", () => {
  it("creates an officer with a demo college owned by the visitor, and audits it without the name", async () => {
    await createOfficer(prisma, alice, { fullName: "Test Officer", collegeName: "Sunrise College", city: "Pune" });

    const college = await prisma.college.findFirstOrThrow({ where: { ownerAuthUserId: alice } });
    expect(college).toMatchObject({ name: "Sunrise College", city: "Pune", kind: "DEMO" });

    const profile = await prisma.profile.findFirstOrThrow({ where: { authUserId: alice, role: "OFFICER" } });
    expect(profile).toMatchObject({ fullName: "Test Officer", email: null, collegeId: college.id });

    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: "profile", entityId: profile.id } });
    expect(audit).toMatchObject({ action: "profile.create", actorId: profile.id, details: { role: "OFFICER" } });
    expect(JSON.stringify(audit.details)).not.toContain("Test Officer");
  });

  it("refuses a second profile with the same role for one visitor", async () => {
    await expectDomainError(
      createOfficer(prisma, alice, { fullName: "Test Officer", collegeName: "Another College", city: "Pune" }),
      /already/i,
    );
  });

  it("lets two visitors each have a college with the same name", async () => {
    await createOfficer(prisma, bala, { fullName: "Other Officer", collegeName: "Sunrise College", city: "Nagpur" });
    expect(await prisma.college.count({ where: { name: "Sunrise College", kind: "DEMO" } })).toBe(2);
  });

  it.each(["example benchmark INSTITUTE", "Example  Benchmark Institute.", "Example-Benchmark Institute"])(
    "refuses a demo college named like a real college (%s)",
    async (collegeName) => {
      const carol = randomUUID();
      await expectDomainError(
        createOfficer(prisma, carol, { fullName: "Test Officer", collegeName, city: "Pune" }),
        /real college/i,
      );
      expect(await prisma.profile.count({ where: { authUserId: carol } })).toBe(0);
    },
  );

  it("turns two racing requests for the same role into one profile and a plain error", async () => {
    const dev = randomUUID();
    const input = { fullName: "Racing Recruiter", companyName: "Race Labs", industry: undefined };
    const results = await Promise.allSettled([
      createRecruiter(prisma, dev, input),
      createRecruiter(prisma, dev, input),
      createRecruiter(prisma, dev, input),
    ]);
    expect(await prisma.profile.count({ where: { authUserId: dev, role: "RECRUITER" } })).toBe(1);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) {
      if (r.status === "rejected") expect(r.reason).toBeInstanceOf(DomainError);
    }
  });

  it("lists only the visitor's own demo colleges", async () => {
    const own = await listWorldColleges(prisma, alice);
    expect(own.map((c) => c.name)).toEqual(["Sunrise College"]);
    const ownIds = own.map((c) => c.id);
    expect(ownIds).not.toContain(realCollegeId);
    const balas = await listWorldColleges(prisma, bala);
    expect(balas).toHaveLength(1);
    expect(balas[0]!.id).not.toBe(ownIds[0]);
  });

  it("creates a student at one of the visitor's own colleges only", async () => {
    const [own] = await listWorldColleges(prisma, alice);
    const [balas] = await listWorldColleges(prisma, bala);

    await expectDomainError(
      createStudent(prisma, alice, { fullName: "Test Student", collegeId: balas!.id }),
      /college/i,
    );
    await expectDomainError(
      createStudent(prisma, alice, { fullName: "Test Student", collegeId: realCollegeId }),
      /college/i,
    );
    await createStudent(prisma, alice, { fullName: "Test Student", collegeId: own!.id });
    const student = await prisma.profile.findFirstOrThrow({ where: { authUserId: alice, role: "STUDENT" } });
    expect(student.collegeId).toBe(own!.id);
  });

  it("creates a recruiter with a company owned by the visitor", async () => {
    await createRecruiter(prisma, alice, { fullName: "Test Recruiter", companyName: "Example Labs", industry: "IT" });
    const company = await prisma.company.findFirstOrThrow({ where: { ownerAuthUserId: alice } });
    expect(company).toMatchObject({ name: "Example Labs", industry: "IT" });
    const recruiter = await prisma.profile.findFirstOrThrow({
      where: { authUserId: alice, role: "RECRUITER" },
      include: { recruiterDetail: true },
    });
    expect(recruiter.recruiterDetail?.companyId).toBe(company.id);
  });

  it("lists the visitor's profiles with their college or company", async () => {
    const personas = await listPersonas(prisma, alice);
    expect(personas).toEqual([
      { role: "OFFICER", fullName: "Test Officer", collegeName: "Sunrise College", companyName: null },
      { role: "RECRUITER", fullName: "Test Recruiter", collegeName: null, companyName: "Example Labs" },
      { role: "STUDENT", fullName: "Test Student", collegeName: "Sunrise College", companyName: null },
    ]);
    expect((await listPersonas(prisma, bala)).map((p) => p.role)).toEqual(["OFFICER"]);
  });
});

describe("actors and role-gated actions", () => {
  it("loads the actor for a role the visitor holds, and nothing for one they don't", async () => {
    const officer = await loadActor(prisma, alice, "OFFICER");
    const recruiter = await loadActor(prisma, alice, "RECRUITER");
    expect(officer).toMatchObject({ authUserId: alice, role: "OFFICER", fullName: "Test Officer" });
    expect(officer?.collegeId).toBeTruthy();
    expect(recruiter?.companyId).toBeTruthy();
    expect(await loadActor(prisma, bala, "STUDENT")).toBeNull();
  });

  it("refuses college.update for a student and a recruiter, and changes nothing", async () => {
    const before = await prisma.college.findFirstOrThrow({ where: { ownerAuthUserId: alice } });
    for (const role of ["STUDENT", "RECRUITER"] as const) {
      const actor = await loadActor(prisma, alice, role);
      const result = await executeAction({
        name: "college.update",
        schema: CollegeUpdate,
        raw: { name: "Taken Over College", city: "Goa" },
        actor,
        handler: (a, data) => updateCollege(prisma, a, data),
      });
      expect(result).toEqual({ status: "error", message: "Your current role can't do that." });
    }
    expect(await prisma.college.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before);
  });

  it("refuses company.update for a student and an officer", async () => {
    for (const role of ["STUDENT", "OFFICER"] as const) {
      const actor = await loadActor(prisma, alice, role);
      const result = await executeAction({
        name: "company.update",
        schema: CompanyUpdate,
        raw: { name: "Taken Over Ltd", industry: "" },
        actor,
        handler: (a, data) => updateCompany(prisma, a, data),
      });
      expect(result).toEqual({ status: "error", message: "Your current role can't do that." });
    }
    expect((await prisma.company.findFirstOrThrow({ where: { ownerAuthUserId: alice } })).name).toBe("Example Labs");
  });

  it("lets the officer update only their own college", async () => {
    const actor = await loadActor(prisma, alice, "OFFICER");
    const result = await executeAction({
      name: "college.update",
      schema: CollegeUpdate,
      raw: { name: "Sunrise College of Engineering", city: "Pune" },
      actor,
      handler: (a, data) => updateCollege(prisma, a, data),
    });
    expect(result.status).toBe("ok");
    const names = (await prisma.college.findMany({ where: { kind: "DEMO" }, orderBy: { name: "asc" } })).map(
      (c) => c.name,
    );
    expect(names).toEqual(["Sunrise College", "Sunrise College of Engineering"]);
  });

  it("refuses renaming a college to a real college's name", async () => {
    const actor = await loadActor(prisma, alice, "OFFICER");
    await expectDomainError(
      updateCollege(prisma, actor!, { name: "Example Benchmark Institute", city: "Pune" }),
      /real college/i,
    );
  });

  it("lets the recruiter update only their own company", async () => {
    const actor = await loadActor(prisma, alice, "RECRUITER");
    const result = await executeAction({
      name: "company.update",
      schema: CompanyUpdate,
      raw: { name: "Example Labs Pvt. Ltd.", industry: "" },
      actor,
      handler: (a, data) => updateCompany(prisma, a, data),
    });
    expect(result.status).toBe("ok");
    const company = await prisma.company.findFirstOrThrow({ where: { ownerAuthUserId: alice } });
    expect(company).toMatchObject({ name: "Example Labs Pvt. Ltd.", industry: null });
  });

  it("lets every role change its own display name and no one else's", async () => {
    for (const role of ["STUDENT", "RECRUITER", "OFFICER"] as const) {
      const actor = await loadActor(prisma, alice, role);
      const result = await executeAction({
        name: "profile.updateName",
        schema: DisplayNameUpdate,
        raw: { role, fullName: `Renamed ${role.toLowerCase()}` },
        actor,
        handler: (a, data) => updateDisplayName(prisma, a, data),
      });
      expect(result.status).toBe("ok");
    }
    expect((await loadActor(prisma, alice, "STUDENT"))?.fullName).toBe("Renamed student");
    expect((await loadActor(prisma, bala, "OFFICER"))?.fullName).toBe("Other Officer");
  });

  it("refuses a name that was typed for another role than the one the visitor acts in now", async () => {
    const officer = await loadActor(prisma, alice, "OFFICER");
    const result = await executeAction({
      name: "profile.updateName",
      schema: DisplayNameUpdate,
      raw: { role: "RECRUITER", fullName: "Another Recruiter" },
      actor: officer,
      handler: (a, data) => updateDisplayName(prisma, a, data),
    });
    expect(result).toEqual({ status: "error", message: expect.stringContaining("switched to another role") });
    expect((await loadActor(prisma, alice, "OFFICER"))?.fullName).toBe(officer?.fullName);
  });
});

describe("database rules for demo colleges", () => {
  it("rejects a demo college without an owner", async () => {
    await expectPgError(
      db.client,
      `insert into college (name, city, kind) values ('Ownerless College', 'Pune', 'DEMO')`,
      [],
      "23514",
    );
  });

  it("rejects a real college with an owner", async () => {
    await expectPgError(
      db.client,
      `insert into college (name, city, kind, owner_auth_user_id) values ('Owned Benchmark', 'Pune', 'BENCHMARK', $1)`,
      [alice],
      "23514",
    );
  });

  it("rejects a second profile with the same role for one visitor", async () => {
    await expectPgError(
      db.client,
      `insert into profile (auth_user_id, role, full_name) values ($1, 'OFFICER', 'Duplicate Officer')`,
      [alice],
      "23505",
    );
  });
});
