"use server";
/**
 * Recruiter actions for jobs and drive requests (PR 3.1). Each goes through executeAction: active
 * profile, role allowed by the permission table, input valid, then the change, limited to the
 * recruiter's own company and demo world.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { executeAction, type ActionState } from "@/lib/auth/action-core";
import { getActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { createJob, deleteJob, requestDrives, updateJob } from "@/lib/demo/jobs";
import { formToObject } from "@/lib/form-data";
import { leaveMessage } from "@/lib/messages-next";
import { DriveRequest, JobDelete, JobInput, JobUpdate } from "@/lib/validation";

function refreshOnSuccess(state: ActionState): ActionState {
  if (state.status === "ok") refresh();
  return state;
}

export async function createJobAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let jobId = "";
  const state = await executeAction({
    name: "job.create",
    schema: JobInput,
    raw: formToObject(formData, ["branches"]),
    actor: await getActor(),
    handler: async (actor, data) => {
      jobId = await createJob(getPrisma(), actor, data);
      return { status: "ok", message: "Job posted." };
    },
  });
  if (state.status !== "ok") return state;
  await leaveMessage("posted");
  redirect(`/recruiter/jobs/${jobId}`);
}

export async function updateJobAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "job.update",
      schema: JobUpdate,
      raw: formToObject(formData, ["branches"]),
      actor: await getActor(),
      handler: (actor, data) => updateJob(getPrisma(), actor, data),
    }),
  );
}

export async function deleteJobAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const state = await executeAction({
    name: "job.delete",
    schema: JobDelete,
    raw: formToObject(formData),
    actor: await getActor(),
    handler: async (actor, data) => {
      await deleteJob(getPrisma(), actor, data);
      return { status: "ok", message: "Job deleted." };
    },
  });
  if (state.status !== "ok") return state;
  await leaveMessage("deleted");
  redirect("/recruiter");
}

export async function requestDriveAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return refreshOnSuccess(
    await executeAction({
      name: "drive.request",
      schema: DriveRequest,
      raw: formToObject(formData, ["collegeIds"]),
      actor: await getActor(),
      handler: (actor, data) => requestDrives(getPrisma(), actor, data),
    }),
  );
}
