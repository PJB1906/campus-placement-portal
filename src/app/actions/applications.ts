"use server";
/**
 * Recruiter actions for applicants (PR 3.2): stage changes and offers. Each goes through
 * executeAction (active profile, role allowed, input valid), then the change, limited to the
 * recruiter's own company's applicants in their own demo world.
 */
import { refresh } from "next/cache";
import { executeAction, type ActionState } from "@/lib/auth/action-core";
import { getActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { changeStage, makeOffer } from "@/lib/demo/applications";
import { formToObject } from "@/lib/form-data";
import { OfferInput, StageChange } from "@/lib/validation";

function refreshOnSuccess(state: ActionState): ActionState {
  if (state.status === "ok") refresh();
  return state;
}

export async function changeStageAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "application.changeStage",
      schema: StageChange,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => changeStage(getPrisma(), actor, data),
    }),
  );
}

export async function makeOfferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "offer.make",
      schema: OfferInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => makeOffer(getPrisma(), actor, data),
    }),
  );
}
