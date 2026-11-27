/**
 * A visitor's private demo world (D16). The visitor's Supabase Auth user id is the world: their
 * profiles (one per role), the colleges they created as an officer and the companies they created
 * as a recruiter. Every query here is limited to one world; real colleges are never joinable.
 * Functions take the database client as a parameter so the integration tests can pass their own.
 */
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { DomainError, type ActionState, type Actor } from "@/lib/auth/action-core";

type Tx = Prisma.TransactionClient;

export const ROLE_LABEL: Record<Role, string> = { STUDENT: "student", RECRUITER: "recruiter", OFFICER: "officer" };
/** Officer first: a student needs a college, which the officer role creates. */
export const ROLE_ORDER: Role[] = ["OFFICER", "RECRUITER", "STUDENT"];

export type Persona = { role: Role; fullName: string; collegeName: string | null; companyName: string | null };

export function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** Two requests racing past the checks below end in a unique violation; report it plainly. */
async function guardUnique<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("That already exists in your demo. Please reload the page.");
    throw err;
  }
}

async function assertRoleFree(tx: Tx, authUserId: string, role: Role): Promise<void> {
  const existing = await tx.profile.findUnique({
    where: { authUserId_role: { authUserId, role } },
    select: { id: true },
  });
  if (existing) throw new DomainError(`You already have a ${ROLE_LABEL[role]} role in this demo.`);
}

/** Letters and digits only, lower case: "IIT  Madras." and "iit madras" compare equal. */
export function comparableName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
}

/** App-level rule (D16): a demo college may not look like a real college. There are only a few. */
async function assertNotRealCollegeName(tx: Tx, name: string): Promise<void> {
  const realNames = await tx.college.findMany({ where: { kind: { not: "DEMO" } }, select: { name: true } });
  const wanted = comparableName(name);
  if (realNames.some((c) => comparableName(c.name) === wanted)) {
    throw new DomainError("That is the name of a real college. Please choose a made-up name for your demo college.");
  }
}

/** Audit details must never hold personal data: roles and field names only. */
export async function audit(
  tx: Tx,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  details: object,
) {
  await tx.auditLog.create({ data: { actorId, action, entity, entityId, details: details as Prisma.InputJsonObject } });
}

export async function listPersonas(db: PrismaClient, authUserId: string): Promise<Persona[]> {
  const profiles = await db.profile.findMany({
    where: { authUserId },
    select: {
      role: true,
      fullName: true,
      college: { select: { name: true } },
      recruiterDetail: { select: { company: { select: { name: true } } } },
    },
  });
  return profiles
    .map((p) => ({
      role: p.role,
      fullName: p.fullName,
      collegeName: p.college?.name ?? null,
      companyName: p.recruiterDetail?.company.name ?? null,
    }))
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}

export async function listWorldColleges(db: PrismaClient, authUserId: string) {
  return db.college.findMany({
    where: { kind: "DEMO", ownerAuthUserId: authUserId },
    select: { id: true, name: true, city: true },
    orderBy: { name: "asc" },
  });
}

export async function loadActor(db: PrismaClient, authUserId: string, role: Role): Promise<Actor | null> {
  const profile = await db.profile.findUnique({
    where: { authUserId_role: { authUserId, role } },
    select: { id: true, fullName: true, collegeId: true, recruiterDetail: { select: { companyId: true } } },
  });
  if (!profile) return null;
  return {
    profileId: profile.id,
    authUserId,
    role,
    fullName: profile.fullName,
    collegeId: profile.collegeId,
    companyId: profile.recruiterDetail?.companyId ?? null,
  };
}

export async function createOfficer(
  db: PrismaClient,
  authUserId: string,
  input: { fullName: string; collegeName: string; city: string },
): Promise<void> {
  await guardUnique(() =>
    db.$transaction(async (tx) => {
      await assertRoleFree(tx, authUserId, "OFFICER");
      await assertNotRealCollegeName(tx, input.collegeName);
      const college = await tx.college.create({
        data: { name: input.collegeName, city: input.city, kind: "DEMO", ownerAuthUserId: authUserId },
      });
      const profile = await tx.profile.create({
        data: { authUserId, role: "OFFICER", fullName: input.fullName, collegeId: college.id },
      });
      await audit(tx, profile.id, "profile.create", "profile", profile.id, { role: "OFFICER" });
    }),
  );
}

export async function createRecruiter(
  db: PrismaClient,
  authUserId: string,
  input: { fullName: string; companyName: string; industry?: string | undefined },
): Promise<void> {
  await guardUnique(() =>
    db.$transaction(async (tx) => {
      await assertRoleFree(tx, authUserId, "RECRUITER");
      const company = await tx.company.create({
        data: { name: input.companyName, industry: input.industry ?? null, ownerAuthUserId: authUserId },
      });
      const profile = await tx.profile.create({
        data: { authUserId, role: "RECRUITER", fullName: input.fullName },
      });
      await tx.recruiterDetail.create({ data: { profileId: profile.id, companyId: company.id } });
      await audit(tx, profile.id, "profile.create", "profile", profile.id, { role: "RECRUITER" });
    }),
  );
}

export async function createStudent(
  db: PrismaClient,
  authUserId: string,
  input: { fullName: string; collegeId: string },
): Promise<void> {
  await guardUnique(() =>
    db.$transaction(async (tx) => {
      await assertRoleFree(tx, authUserId, "STUDENT");
      // Only a demo college from the visitor's own world: never a real one, never another visitor's.
      const college = await tx.college.findFirst({
        where: { id: input.collegeId, kind: "DEMO", ownerAuthUserId: authUserId },
        select: { id: true },
      });
      if (!college) throw new DomainError("Choose one of the colleges in your demo.");
      const profile = await tx.profile.create({
        data: { authUserId, role: "STUDENT", fullName: input.fullName, collegeId: college.id },
      });
      await audit(tx, profile.id, "profile.create", "profile", profile.id, { role: "STUDENT" });
    }),
  );
}

export async function updateDisplayName(
  db: PrismaClient,
  actor: Actor,
  input: { fullName: string },
): Promise<ActionState> {
  await db.$transaction(async (tx) => {
    const { count } = await tx.profile.updateMany({
      where: { id: actor.profileId, authUserId: actor.authUserId },
      data: { fullName: input.fullName },
    });
    if (count !== 1) throw new DomainError("That profile is not in your demo.");
    await audit(tx, actor.profileId, "profile.update", "profile", actor.profileId, { fields: ["fullName"] });
  });
  return { status: "ok", message: "Name saved." };
}

export async function updateCollege(
  db: PrismaClient,
  actor: Actor,
  input: { name: string; city: string },
): Promise<ActionState> {
  const collegeId = actor.collegeId;
  if (!collegeId) throw new DomainError("Your officer role has no college.");
  // No unique-violation guard needed: a visitor has one officer role, so one demo college.
  await db.$transaction(async (tx) => {
    await assertNotRealCollegeName(tx, input.name);
    const { count } = await tx.college.updateMany({
      where: { id: collegeId, kind: "DEMO", ownerAuthUserId: actor.authUserId },
      data: { name: input.name, city: input.city },
    });
    if (count !== 1) throw new DomainError("That college is not in your demo.");
    await audit(tx, actor.profileId, "college.update", "college", collegeId, { fields: ["name", "city"] });
  });
  return { status: "ok", message: "College details saved." };
}

export async function updateCompany(
  db: PrismaClient,
  actor: Actor,
  input: { name: string; industry?: string | undefined },
): Promise<ActionState> {
  const companyId = actor.companyId;
  if (!companyId) throw new DomainError("Your recruiter role has no company.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.company.updateMany({
      where: { id: companyId, ownerAuthUserId: actor.authUserId },
      data: { name: input.name, industry: input.industry ?? null },
    });
    if (count !== 1) throw new DomainError("That company is not in your demo.");
    await audit(tx, actor.profileId, "company.update", "company", companyId, { fields: ["name", "industry"] });
  });
  return { status: "ok", message: "Company details saved." };
}
