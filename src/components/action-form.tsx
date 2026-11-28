"use client";
/**
 * A form wired to a server action through useActionState. Shows the action's message and any
 * field errors (with the field's label) after submitting.
 *
 * React resets a form after its action runs, which would wipe what the visitor typed when the
 * server rejects it. So with JavaScript on, submit goes through a transition instead (no reset);
 * without JavaScript the plain form action still works.
 */
import { startTransition, useActionState, type FormEvent, type ReactNode } from "react";
import type { ActionState } from "@/lib/auth/action-core";

const IDLE: ActionState = { status: "idle" };

export function ActionForm({
  action,
  submitLabel,
  pendingLabel = "Saving…",
  submitName,
  fieldLabels,
  children,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  /** Shown on the button while the action runs. */
  pendingLabel?: string;
  /**
   * The button's name for screen readers when the same label repeats on a page (one "Apply" per
   * drive). It must start with the visible label, so voice control still finds the button.
   */
  submitName?: string;
  fieldLabels: Record<string, string>;
  children: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const fieldErrors = state.status === "error" ? Object.entries(state.fieldErrors ?? {}) : [];

  function submitKeepingInput(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form action={formAction} onSubmit={submitKeepingInput} className="flex flex-col gap-3">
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
        aria-label={submitName}
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:hover:bg-zinc-300 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
