"use server";
/**
 * Officer actions for drive requests (PR 5.1). Each goes through executeAction (active profile, role
 * allowed, input valid), then the change, limited to drives at the officer's own college in their
 * own demo world.
 */
import { refresh } from "next/cache";
import { executeAction, type ActionState } from "@/lib/auth/action-core";
import { getActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { approveDrive, closeDrive, rejectDrive, setDriveDate } from "@/lib/demo/officer-drives";
import { formToObject } from "@/lib/form-data";
import { recordActionEvent } from "@/lib/usage-next";
import { ApproveDriveInput, CloseDriveInput, DriveDateInput, RejectDriveInput } from "@/lib/validation";

function refreshOnSuccess(state: ActionState): ActionState {
  if (state.status === "ok") refresh();
  return state;
}

export async function approveDriveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "drive.approve",
      schema: ApproveDriveInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: async (actor, data) => {
        const state = await approveDrive(getPrisma(), actor, data);
        if (state.status === "ok") await recordActionEvent("drive_approved", actor.role, "/officer/drives");
        return state;
      },
    }),
  );
}

export async function rejectDriveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "drive.reject",
      schema: RejectDriveInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => rejectDrive(getPrisma(), actor, { driveId: data.driveId }),
    }),
  );
}

export async function closeDriveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "drive.close",
      schema: CloseDriveInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => closeDrive(getPrisma(), actor, { driveId: data.driveId }),
    }),
  );
}

export async function setDriveDateAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "drive.setDate",
      schema: DriveDateInput,
      raw: formToObject(formData),
      actor: await getActor(),
      handler: (actor, data) => setDriveDate(getPrisma(), actor, data),
    }),
  );
}
