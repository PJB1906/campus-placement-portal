"use server";
/**
 * Small settings actions for each role area. Each one goes through executeAction: active profile,
 * role allowed by the permission table, input valid, then the change, limited to the visitor's
 * own world.
 */
import { refresh } from "next/cache";
import { executeAction, type ActionState } from "@/lib/auth/action-core";
import { getActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { updateCollege, updateCompany, updateDisplayName } from "@/lib/demo/world";
import { CollegeUpdate, CompanyUpdate, DisplayNameUpdate } from "@/lib/validation";

function refreshOnSuccess(state: ActionState): ActionState {
  if (state.status === "ok") refresh();
  return state;
}

export async function saveDisplayName(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "profile.updateName",
      schema: DisplayNameUpdate,
      raw: Object.fromEntries(formData),
      actor: await getActor(),
      handler: (actor, data) => updateDisplayName(getPrisma(), actor, data),
    }),
  );
}

export async function saveCollege(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "college.update",
      schema: CollegeUpdate,
      raw: Object.fromEntries(formData),
      actor: await getActor(),
      handler: (actor, data) => updateCollege(getPrisma(), actor, data),
    }),
  );
}

export async function saveCompany(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "company.update",
      schema: CompanyUpdate,
      raw: Object.fromEntries(formData),
      actor: await getActor(),
      handler: (actor, data) => updateCompany(getPrisma(), actor, data),
    }),
  );
}
