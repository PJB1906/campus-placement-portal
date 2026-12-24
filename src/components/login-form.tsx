"use client";
/**
 * The form of a first login. Where a new demo account must be opened on the live site, it also shows Cloudflare's
 * check of the browser, and can be sent only once that check has passed. `siteKey` is null where no check is needed:
 * for a visitor who has a demo already, and wherever the check is switched off.
 */
import { useState, type ReactNode } from "react";
import { ActionForm } from "@/components/action-form";
import { BrowserCheck, RUNNING, type Check } from "@/components/browser-check";
import { Notice } from "@/components/page-parts";
import type { ActionState } from "@/lib/auth/action-core";

export function LoginForm({
  action,
  siteKey,
  submitLabel,
  fieldLabels,
  children,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  siteKey: string | null;
  submitLabel: string;
  fieldLabels: Record<string, string>;
  children: ReactNode;
}) {
  const [check, setCheck] = useState<Check>(RUNNING);
  const [tries, setTries] = useState(0);

  async function send(previous: ActionState, data: FormData): Promise<ActionState> {
    const answer = await action(previous, data);
    // A refused try has used up its token, unless the server stopped at a typing mistake: then nobody looked at it.
    if (answer.status === "error" && !answer.fieldErrors) setTries((n) => n + 1);
    return answer;
  }

  return (
    <ActionForm
      action={send}
      submitLabel={submitLabel}
      pendingLabel="Logging in…"
      fieldLabels={fieldLabels}
      blocked={siteKey !== null && check.state !== "passed"}
      note={
        siteKey !== null && check.state === "running" ? "Checking your browser. This usually takes a moment." : null
      }
    >
      {children}
      {siteKey !== null && (
        <>
          <input type="hidden" name="captcha" value={check.state === "passed" ? check.token : ""} />
          {/* A new key is a new check. */}
          <BrowserCheck key={tries} siteKey={siteKey} onChange={setCheck} />
          {check.state === "failed" && (
            <Notice tone="danger" role="alert">
              The check of your browser didn&apos;t work, so you can&apos;t log in. Reload the page to try again. If you
              block scripts, allow challenges.cloudflare.com.
            </Notice>
          )}
        </>
      )}
    </ActionForm>
  );
}
