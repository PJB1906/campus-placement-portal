"use server";
/**
 * The role logins (D25). The first login to a role creates that role in the visitor's private demo (D16), and the
 * very first one also opens the anonymous account behind the demo, so there is no email or password. After that,
 * logging in picks a role the visitor already has. Input is checked with Zod; who the visitor is comes from
 * verified claims, never from the form.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";
import type { Role } from "@/generated/prisma/enums";
import { parseInput, runHandler, type ActionState } from "@/lib/auth/action-core";
import { clearActiveRole, setActiveRole } from "@/lib/auth/actor";
import { openDemoAccount } from "@/lib/auth/demo-account";
import { LOGIN, ROLE_HOME, ROLE_LOGIN } from "@/lib/auth/routes";
import { getViewer } from "@/lib/auth/viewer";
import { getPrisma } from "@/lib/db";
import { createOfficer, createRecruiter, createStudent, loadActor } from "@/lib/demo/world";
import { createLogger } from "@/lib/logger";
import { leaveMessage } from "@/lib/messages-next";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { EndDemoInput, LoginInput, OfficerFirstLogin, RecruiterFirstLogin, StudentFirstLogin } from "@/lib/validation";

const log = createLogger("auth");

async function firstLogin<S extends z.ZodType>(
  role: Role,
  schema: S,
  formData: FormData,
  create: (authUserId: string, data: z.output<S>) => Promise<void>,
): Promise<ActionState> {
  // Before anything else, so a typing mistake costs neither a new account nor the browser check's token.
  const input = parseInput(schema, Object.fromEntries(formData));
  if (!input.ok) return input.state;
  const account = await openDemoAccount(formData.get("captcha"));
  if (!account.ok) {
    // The page may be from before the visitor's demo ended, and then it shows no browser check. Drawing it again
    // adds the check and keeps what was typed.
    refresh();
    return { status: "error", message: account.problem };
  }
  const created = await runHandler(async () => {
    await create(account.authUserId, input.data);
    return { status: "ok", message: "Logged in." };
  });
  if (created.status !== "ok") return created;
  await setActiveRole(role);
  redirect(ROLE_HOME[role]);
}

export async function firstOfficerLogin(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return firstLogin("OFFICER", OfficerFirstLogin, formData, (id, data) => createOfficer(getPrisma(), id, data));
}

export async function firstRecruiterLogin(_prev: ActionState, formData: FormData): Promise<ActionState> {
  return firstLogin("RECRUITER", RecruiterFirstLogin, formData, (id, data) => createRecruiter(getPrisma(), id, data));
}

export async function firstStudentLogin(_prev: ActionState, formData: FormData): Promise<ActionState> {
  // A student needs a college from a demo that exists, so this login never opens a new one.
  if (!(await getViewer())) redirect(ROLE_LOGIN.STUDENT);
  return firstLogin("STUDENT", StudentFirstLogin, formData, (id, data) => createStudent(getPrisma(), id, data));
}

/** Logs in to a role the visitor already has. This is also how they switch from one role to another. */
export async function logIn(formData: FormData): Promise<void> {
  const input = LoginInput.safeParse(Object.fromEntries(formData));
  if (!input.success) redirect(LOGIN);
  const { role } = input.data;
  const viewer = await getViewer();
  const actor = viewer && (await loadActor(getPrisma(), viewer.authUserId, role));
  if (!actor) redirect(ROLE_LOGIN[role]);
  await setActiveRole(role);
  redirect(ROLE_HOME[role]);
}

/** Leaves the role. The demo stays in this browser, so the visitor can log in again. */
export async function logOut(): Promise<void> {
  await clearActiveRole();
  await leaveMessage("loggedOut");
  redirect(LOGIN);
}

/** Ends the demo for good: nobody can sign back in to an anonymous account. */
export async function endDemo(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const input = parseInput(EndDemoInput, Object.fromEntries(formData));
  if (!input.ok) return input.state;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    log.warn("ending a demo failed", { code: error.code ?? "unknown", status: error.status ?? 0 });
    return { status: "error", message: "Your demo could not be ended. Please try again in a minute." };
  }
  await clearActiveRole();
  await leaveMessage("ended");
  redirect("/");
}
