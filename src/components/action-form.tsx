"use client";
/**
 * A form wired to a server action through useActionState. After submitting it shows the action's message beside the
 * button, or at the bottom of the page if the form is gone by then (`vanishes`). When the server refuses, it lists the
 * problems above the fields (with each field's label, which leads to the field) and moves focus there, so a screen
 * reader reads them out, and each field shows its own message (FieldErrors, read by src/components/fields.tsx).
 *
 * React resets a form after its action runs, which would wipe what the visitor typed when the server rejects it. So
 * submit goes through a transition instead (no reset).
 */
import {
  createContext,
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { BUTTON } from "@/components/button-style";
import { useFocusGoesOn } from "@/components/focus-goes-on";
import { Icon } from "@/components/icons";
import type { ActionState } from "@/lib/auth/action-core";
import { say } from "@/lib/messages";

const IDLE: ActionState = { status: "idle" };
const NO_ERRORS: Record<string, string[] | undefined> = {};

/** The id of a form's field, which the list of problems links to. */
export const fieldId = (formId: string, field: string) => `${formId}-${field}`;

/** What the fields of a form need: a prefix for their ids, and the server's messages by field name. */
export const FieldErrors = createContext<{ formId: string; errors: Record<string, string[] | undefined> } | null>(null);

export function ActionForm({
  action,
  submitLabel,
  pendingLabel = "Saving…",
  submitName,
  tone = "primary",
  fieldLabels,
  vanishes = false,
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
  tone?: "primary" | "secondary";
  fieldLabels: Record<string, string>;
  /** True for a form that goes away with its step, such as the one that asks the last college for a drive. */
  vanishes?: boolean;
  /** True while the form can't be sent yet. `note` can say what it is waiting for. */
  blocked?: boolean;
  /** Shown beside the button until the server has saved something. */
  note?: string | null;
  children: ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const done = useFocusGoesOn(button);
  const [state, formAction, pending] = useActionState(vanishes ? sendOnce : action, IDLE);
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

  async function sendOnce(previous: ActionState, data: FormData): Promise<ActionState> {
    const answer = await action(previous, data);
    if (answer.status !== "ok") return answer;
    done();
    say(answer.message);
    return IDLE;
  }

  function submitKeepingInput(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  }

  // The link only names the field: moving there must not add a step to the browser's Back button.
  function goToField(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    document.getElementById(event.currentTarget.hash.slice(1))?.focus();
  }

  return (
    <FieldErrors.Provider value={{ formId, errors }}>
      <form action={formAction} onSubmit={submitKeepingInput} className="flex flex-col gap-4">
        {state.status === "error" && (
          <div
            ref={problems}
            tabIndex={-1}
            role="alert"
            className="flex gap-3 rounded-lg bg-danger-soft px-4 py-3 text-danger"
          >
            <Icon name="alert" className="mt-0.5 size-5" />
            <div className="min-w-0">
              <p className="font-medium">{state.message}</p>
              {fieldErrors.length > 0 && (
                <ul className="list-disc pl-5">
                  {fieldErrors.map(([field, messages]) => (
                    <li key={field}>
                      <a href={`#${fieldId(formId, field)}`} onClick={goToField} className="inline underline">
                        {fieldLabels[field] ?? field}
                      </a>
                      : {messages?.join(" ")}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
        {children}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            ref={button}
            type="submit"
            disabled={pending || blocked}
            aria-label={submitName}
            className={BUTTON[tone]}
          >
            {pending && <Icon name="spinner" className="size-5 animate-spin" />}
            {pending ? pendingLabel : submitLabel}
          </button>
          {/* Always on the page (hidden while empty), so a screen reader announces the message when it arrives. */}
          <p
            role="status"
            className={`flex items-center gap-2 empty:sr-only ${state.status === "ok" ? "font-medium text-success" : "text-sm text-muted"}`}
          >
            {state.status === "ok" ? (
              <>
                <Icon name="check" />
                {state.message}
              </>
            ) : (
              note
            )}
          </p>
        </div>
      </form>
    </FieldErrors.Provider>
  );
}
