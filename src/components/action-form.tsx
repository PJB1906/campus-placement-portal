"use client";
/**
 * A form wired to a server action through useActionState. After submitting it shows the action's
 * message. When the server refuses, it lists the problems (with each field's label) and moves focus
 * there, so a screen reader reads them out, and each field shows its own message (FieldErrors, read by
 * src/components/fields.tsx).
 *
 * React resets a form after its action runs, which would wipe what the visitor typed when the
 * server rejects it. So with JavaScript on, submit goes through a transition instead (no reset);
 * without JavaScript the plain form action still works.
 */
import {
  createContext,
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import type { ActionState } from "@/lib/auth/action-core";

const IDLE: ActionState = { status: "idle" };
const NO_ERRORS: Record<string, string[] | undefined> = {};

/** What the fields of a form need: a prefix for their ids, and the server's messages by field name. */
export const FieldErrors = createContext<{ formId: string; errors: Record<string, string[] | undefined> } | null>(null);

export function ActionForm({
  action,
  submitLabel,
  pendingLabel = "Saving…",
  submitName,
  fieldLabels,
  blocked = false,
  note = null,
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
  /** True while the form can't be sent yet. `note` can say what it is waiting for. */
  blocked?: boolean;
  /** Shown above the button until the server has saved something. */
  note?: string | null;
  children: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const formId = useId();
  const problems = useRef<HTMLDivElement>(null);
  const answered = useRef<ActionState>(IDLE);
  const errors = state.status === "error" ? (state.fieldErrors ?? NO_ERRORS) : NO_ERRORS;
  const fieldErrors = Object.entries(errors);

  // Each answer from the server is a new state. When it is a refusal, focus goes to the list of problems,
  // but only once: Next keeps recent pages and runs this again whenever one is shown again, and coming
  // back to a page must not move focus to an old refusal.
  useEffect(() => {
    if (state.status === "error" && answered.current !== state) problems.current?.focus();
    answered.current = state;
  }, [state]);

  function submitKeepingInput(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <FieldErrors.Provider value={{ formId, errors }}>
      <form action={formAction} onSubmit={submitKeepingInput} className="flex flex-col gap-3">
        {children}
        {state.status === "error" && (
          <div ref={problems} tabIndex={-1} role="alert" className="text-sm text-red-700 dark:text-red-400">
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
        {/* Always on the page (hidden while empty), so a screen reader announces the message when it arrives. */}
        <p
          role="status"
          className={`text-sm empty:sr-only ${state.status === "ok" ? "text-green-700 dark:text-green-400" : "text-zinc-600 dark:text-zinc-400"}`}
        >
          {state.status === "ok" ? state.message : note}
        </p>
        <button
          type="submit"
          disabled={pending || blocked}
          aria-label={submitName}
          className="self-start rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:hover:bg-zinc-300 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? pendingLabel : submitLabel}
        </button>
      </form>
    </FieldErrors.Provider>
  );
}
