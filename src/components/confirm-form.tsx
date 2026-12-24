"use client";
/**
 * A step that can't be undone. Its button opens a window that says what will happen, and only the window's own button
 * takes the step. The browser itself keeps the keyboard inside an open window, closes it on Escape and then goes back
 * to the button. The server refuses the step without the window's answer (`confirm`).
 */
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BUTTON } from "@/components/button-style";
import { useFocusGoesOn } from "@/components/focus-goes-on";
import { Icon } from "@/components/icons";
import { Notice } from "@/components/page-parts";
import type { ActionState } from "@/lib/auth/action-core";
import { say } from "@/lib/messages";

type Step = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  /** What the server needs to know: the id of the record, and what should become of it. */
  fields?: Record<string, string>;
  /** The window's title, a question. Below it stands what will happen. */
  question: string;
  children: ReactNode;
  /** The window's button that takes the step, and what it says while the server works on it. */
  answer: string;
  pendingLabel: string;
  /** False for a step that is good news, such as accepting an offer. */
  danger?: boolean;
};

export function ConfirmForm({
  label,
  name,
  className,
  ...step
}: Step & {
  /** The button on the page. `name` is for screen readers, where the same label repeats; it starts with the label. */
  label: string;
  name?: string;
  className: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useFocusGoesOn(button);
  const [closed, setClosed] = useState(0);
  const id = useId();

  // Next keeps recent pages in the background. A window left open there would go on blocking the page in front.
  useEffect(() => {
    const el = dialog.current;
    return () => el?.close();
  }, []);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-label={name}
        onClick={() => dialog.current?.showModal()}
        className={className}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-labelledby={`${id}-question`}
        aria-describedby={`${id}-text`}
        onClose={() => setClosed(closed + 1)}
        // The form covers the whole window, so a click on the window itself is one beside it.
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
        className="window"
      >
        {/* A new form each time: it has forgotten what the server said before. */}
        <Question
          key={closed}
          id={id}
          {...step}
          onCancel={() => dialog.current?.close()}
          onDone={(message) => {
            done();
            dialog.current?.close();
            say(message);
          }}
        />
      </dialog>
    </>
  );
}

function Question({
  id,
  action,
  fields = {},
  question,
  children,
  answer,
  pendingLabel,
  danger = true,
  onCancel,
  onDone,
}: Step & { id: string; onCancel: () => void; onDone: (message: string) => void }) {
  async function send(previous: ActionState, data: FormData): Promise<ActionState> {
    const result = await action(previous, data);
    if (result.status === "ok") onDone(result.message);
    return result;
  }
  const [state, formAction, pending] = useActionState(send, { status: "idle" });
  const problem = state.status === "error" && (Object.values(state.fieldErrors ?? {}).flat()[0] ?? state.message);

  return (
    <form action={formAction} className="flex flex-col gap-6 p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row">
        <span
          className={`flex size-11 shrink-0 items-center justify-center rounded-full ${danger ? "bg-danger-soft text-danger" : "bg-primary-soft text-primary-strong"}`}
        >
          <Icon name={danger ? "alert" : "check"} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={`${id}-question`} className="text-lg">
            {question}
          </h2>
          <p id={`${id}-text`} className="text-muted">
            {children}
          </p>
        </div>
      </div>
      {problem && (
        <Notice tone="danger" role="alert">
          {problem}
        </Notice>
      )}
      <input type="hidden" name="confirm" value="on" />
      {Object.entries(fields).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <div className="flex flex-wrap justify-end gap-3">
        {/* It comes first, so the window opens on the answer that changes nothing. */}
        <button type="button" onClick={onCancel} className={BUTTON.secondary}>
          Cancel
        </button>
        <button type="submit" disabled={pending} className={danger ? BUTTON.dangerNow : BUTTON.primary}>
          {pending && <Icon name="spinner" className="size-5 animate-spin" />}
          {pending ? pendingLabel : answer}
        </button>
      </div>
    </form>
  );
}
