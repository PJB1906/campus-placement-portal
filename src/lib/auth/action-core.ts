/**
 * The checks every role-gated server action runs, in order: signed in with an active profile, the
 * profile's role may run the action (permissions.ts), the input passes its Zod schema. Only then
 * does the handler run. No Next.js imports here, so unit and integration tests can call it.
 */
import { z } from "zod";
import type { Role } from "@/generated/prisma/enums";
import { createLogger } from "@/lib/logger";
import { can, type ActionName } from "./permissions";

/** The active profile acting in the visitor's demo world (D16). `authUserId` identifies the world. */
export type Actor = {
  profileId: string;
  authUserId: string;
  role: Role;
  fullName: string;
  collegeId: string | null;
  companyId: string | null;
};

export type ActionState =
  | { status: "idle" }
  | { status: "ok"; message: string }
  | { status: "error"; message: string; fieldErrors?: Record<string, string[] | undefined> };

/** An expected failure whose message is safe to show to the visitor. */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainError";
  }
}

const log = createLogger("actions");

/** Parses `raw`; on failure returns the error state to show next to the form fields. */
export function parseInput<S extends z.ZodType>(
  schema: S,
  raw: unknown,
): { ok: true; data: z.output<S> } | { ok: false; state: ActionState } {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data };
  const fieldErrors = z.flattenError(parsed.error).fieldErrors as Record<string, string[] | undefined>;
  return { ok: false, state: { status: "error", message: "Please check the highlighted fields.", fieldErrors } };
}

/** Runs `handler` and turns a DomainError into an error state; anything else is a real failure. */
export async function runHandler(handler: () => Promise<ActionState>): Promise<ActionState> {
  try {
    return await handler();
  } catch (err) {
    if (err instanceof DomainError) return { status: "error", message: err.message };
    throw err;
  }
}

export async function executeAction<S extends z.ZodType>(opts: {
  name: ActionName;
  schema: S;
  raw: unknown;
  actor: Actor | null;
  handler: (actor: Actor, data: z.output<S>) => Promise<ActionState>;
}): Promise<ActionState> {
  const { name, schema, raw, actor, handler } = opts;
  if (!actor) return { status: "error", message: "Please choose a role in your demo first." };
  if (!can(actor.role, name)) {
    // Action and role only: no ids or names in logs.
    log.warn("action refused", { action: name, role: actor.role });
    return { status: "error", message: "Your current role can't do that." };
  }
  const input = parseInput(schema, raw);
  if (!input.ok) return input.state;
  return runHandler(() => handler(actor, input.data));
}
