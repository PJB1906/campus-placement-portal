"use server";
/**
 * Student actions (Phase 4). Each goes through executeAction (active profile, role allowed, input
 * valid), then the change, limited to the student's own profile in their own demo world.
 */
import { refresh } from "next/cache";
import { executeAction, type ActionState } from "@/lib/auth/action-core";
import { getActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { saveStudentDetail } from "@/lib/demo/students";
import { formToObject } from "@/lib/form-data";
import { StudentDetailInput } from "@/lib/validation";

export async function saveStudentDetailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await executeAction({
    name: "studentDetail.update",
    schema: StudentDetailInput,
    raw: formToObject(formData),
    actor: await getActor(),
    handler: (actor, data) => saveStudentDetail(getPrisma(), actor, data),
  });
  if (state.status === "ok") refresh();
  return state;
}
