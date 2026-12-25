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

/** How long an opened window waits before it takes a click, in milliseconds: until a double click must be over. */
const WAITS = 500;

export function ConfirmForm({
  action,
  fields = {},
  label,
  name,
  className,
  question,
  children,
  answer,
  pendingLabel,
  danger = true,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  /** What the server needs to know: the id of the record, and what should become of it. */
  fields?: Record<string, string>;
  /** The button on the page. `name` is for screen readers, where the same label repeats; it starts with the label. */
  label: string;
  name?: string;
  className: string;
  /** The window's title. Below it stands what will happen (`children`). */
  question: string;
  children: ReactNode;
  /** The window's button that takes the step, and what it says while the server works on it. */
  answer: string;
  pendingLabel: string;
  /** False for a step that is good news, such as accepting an offer. */
  danger?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const done = useFocusGoesOn(button);
  const id = useId();

  async function send(previous: ActionState, data: FormData): Promise<ActionState> {
    const result = await action(previous, data);
    if (result.status === "ok") {
      done();
      dialog.current?.close();
      say(result.message);
    }
    return result;
  }
  const [state, formAction, pending] = useActionState(send, { status: "idle" });
  // A refusal belongs to the window as it was then. Opened again, it starts afresh.
  const [forgotten, setForgotten] = useState(state);
  const problem =
    state.status === "error" &&
    state !== forgotten &&
    (Object.values(state.fieldErrors ?? {}).flat()[0] ?? state.message);

  // The second click of a double click on the page's button lands on the window or beside it. It must neither take the
  // step nor close the window again.
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setReady(true), WAITS);
    return () => {
      clearTimeout(timer);
      setReady(false);
    };
  }, [open]);

  // Next keeps recent pages in the background. A window left open there would go on blocking the page in front.
  useEffect(() => {
    const el = dialog.current;
    return () => el?.close();
  }, []);

  /** Leaves without taking the step, which is too late once the server is at it. */
  function leave() {
    if (!pending) dialog.current?.close();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-label={name}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
        className={className}
      >
        {label}
      </button>
      <dialog
        ref={dialog}
        role="alertdialog"
        aria-labelledby={`${id}-question`}
        aria-describedby={`${id}-text`}
        // Without this a browser lets a second Escape through, whatever `onCancel` says.
        closedby={pending ? "none" : "closerequest"}
        onCancel={(event) => {
          event.preventDefault();
          leave();
        }}
        onClose={() => {
          setOpen(false);
          setForgotten(state);
        }}
        // The form covers the whole window, so a click on the window itself is one beside it.
        onClick={(event) => ready && event.target === event.currentTarget && leave()}
        className="window"
      >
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
            <button type="button" onClick={leave} disabled={pending} className={BUTTON.secondary}>
              Cancel
            </button>
            <button type="submit" disabled={pending || !ready} className={danger ? BUTTON.dangerNow : BUTTON.primary}>
              {pending && <Icon name="spinner" className="size-5 animate-spin" />}
              {pending ? pendingLabel : answer}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
