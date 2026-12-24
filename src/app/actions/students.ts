"use server";
/**
 * Student actions (Phase 4). Each goes through executeAction (active profile, role allowed, input
 * valid), then the change, limited to the student's own profile in their own demo world.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { executeAction, type ActionState } from "@/lib/auth/action-core";
import { getActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { acceptOffer, applyToDrive, declineOffer, withdrawApplication } from "@/lib/demo/student-applications";
import { saveStudentDetail } from "@/lib/demo/students";
import { formToObject } from "@/lib/form-data";
import { leaveMessage } from "@/lib/messages-next";
import { recordActionEvent } from "@/lib/usage-next";
import { AcceptOfferInput, ApplyInput, DeclineOfferInput, StudentDetailInput, WithdrawInput } from "@/lib/validation";

function refreshOnSuccess(state: ActionState): ActionState {
  if (state.status === "ok") refresh();
  return state;
}

export async function saveStudentDetailAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "studentDetail.update",
      schema: StudentDetailInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => saveStudentDetail(getPrisma(), actor, data),
    }),
  );
}

/** On success the student lands on their applications, where the new one shows as "Applied". */
export async function applyAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await executeAction({
    name: "application.apply",
    schema: ApplyInput,
    raw: formToObject(formData),
    actor: await getActor(),
    handler: async (actor, data) => {
      const state = await applyToDrive(getPrisma(), actor, data);
      if (state.status === "ok") await recordActionEvent("apply", actor.role, "/student/drives");
      return state;
    },
  });
  if (state.status !== "ok") return state;
  await leaveMessage("applied");
  redirect("/student/applications");
}

export async function withdrawAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "application.withdraw",
      schema: WithdrawInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => withdrawApplication(getPrisma(), actor, { applicationId: data.applicationId }),
    }),
  );
}

export async function acceptOfferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "offer.respond",
      schema: AcceptOfferInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: async (actor, data) => {
        const state = await acceptOffer(getPrisma(), actor, { applicationId: data.applicationId });
        if (state.status === "ok") await recordActionEvent("offer_accepted", actor.role, "/student/applications");
        return state;
      },
    }),
  );
}

export async function declineOfferAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "offer.respond",
      schema: DeclineOfferInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => declineOffer(getPrisma(), actor, { applicationId: data.applicationId }),
    }),
  );
}
