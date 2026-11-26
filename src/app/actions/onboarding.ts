"use server";
/**
 * Creating a role in the visitor's demo world, and switching between the roles they hold (D16).
 * These need a signed-in visitor but no active role. Input is checked with Zod; the visitor comes
 * from verified claims, never from the form.
 */
import { redirect } from "next/navigation";
import type { z } from "zod";
import type { Role } from "@/generated/prisma/enums";
import { parseInput, runHandler, type ActionState } from "@/lib/auth/action-core";
import { setActiveRole } from "@/lib/auth/actor";
import { ROLE_HOME } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { createOfficer, createRecruiter, createStudent, loadActor } from "@/lib/demo/world";
import { OfficerOnboarding, RecruiterOnboarding, StudentOnboarding, SwitchRole } from "@/lib/validation";

async function onboard<S extends z.ZodType>(
  role: Role,
  schema: S,
  formData: FormData,
  create: (authUserId: string, data: z.output<S>) => Promise<void>,
): Promise<ActionState> {
  const viewer = await getViewer();
  if (!viewer) redirect("/");
  const input = parseInput(schema, Object.fromEntries(formData));
  if (!input.ok) return input.state;
  const result = await runHandler(async () => {
    await create(viewer.authUserId, input.data);
    return { status: "ok", message: "Role created." };
  });
  if (result.status !== "ok") return result;
  await setActiveRole(role);
  redirect(ROLE_HOME[role]);
}

export async function createOfficerRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return onboard("OFFICER", OfficerOnboarding, formData, (id, data) => createOfficer(getPrisma(), id, data));
}

export async function createRecruiterRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return onboard("RECRUITER", RecruiterOnboarding, formData, (id, data) => createRecruiter(getPrisma(), id, data));
}

export async function createStudentRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return onboard("STUDENT", StudentOnboarding, formData, (id, data) => createStudent(getPrisma(), id, data));
}

/** Act as another role the visitor already holds. */
export async function switchRole(formData: FormData): Promise<void> {
  const viewer = await getViewer();
  if (!viewer) redirect("/");
  const input = SwitchRole.safeParse(Object.fromEntries(formData));
  if (!input.success) redirect("/onboarding");
  const actor = await loadActor(getPrisma(), viewer.authUserId, input.data.role);
  if (!actor) redirect("/onboarding");
  await setActiveRole(actor.role);
  redirect(ROLE_HOME[actor.role]);
}
