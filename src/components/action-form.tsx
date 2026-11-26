"use client";
/**
 * A form wired to a server action through useActionState. Shows the action's message and any
 * field errors (with the field's label) after submitting.
 */
import { useActionState, type ReactNode } from "react";
import type { ActionState } from "@/lib/auth/action-core";

const IDLE: ActionState = { status: "idle" };

export function ActionForm({
  action,
  submitLabel,
  fieldLabels,
  children,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  fieldLabels: Record<string, string>;
  children: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const fieldErrors = state.status === "error" ? Object.entries(state.fieldErrors ?? {}) : [];

  return (
    <form action={formAction} className="flex flex-col gap-3">
      {children}
      {state.status === "error" && (
        <div role="alert" className="text-sm text-red-700 dark:text-red-400">
          <p>{state.message}</p>
          {fieldErrors.length > 0 && (
            <ul className="list-disc pl-5">
              {fieldErrors.map(([field, messages]) => (
                <li key={field}>
                  {fieldLabels[field] ?? field}: {messages?.join(" ")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {state.status === "ok" && (
        <p role="status" className="text-sm text-green-700 dark:text-green-400">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
