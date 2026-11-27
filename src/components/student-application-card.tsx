/**
 * One of the student's applications: where it stands, its history, any offer, and withdrawing,
 * which must be ticked to confirm (the server checks the tick too). The server checks every move again.
 */
import { withdrawAction } from "@/app/actions/students";
import { ActionForm } from "@/components/action-form";
import type { StudentApplicationView } from "@/lib/demo/student-applications";
import { APPLICATION_STATUS_LABEL, formatDate, formatInr } from "@/lib/format";

export function StudentApplicationCard({ application: a }: { application: StudentApplicationView }) {
  return (
    <li className="flex flex-col gap-3 rounded border border-zinc-300 p-3 dark:border-zinc-700">
      <div>
        <h3 className="font-medium">{a.title}</h3>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          {a.companyName} · {a.location} · Applied on {formatDate(a.appliedOn)}
        </p>
        {/* Announced when it changes: after withdrawing, the form that did it is gone. */}
        <p aria-live="polite">
          Status: <strong data-testid="application-status">{APPLICATION_STATUS_LABEL[a.status]}</strong>
        </p>
        {a.offer && (
          <p className="text-sm">
            Offer: {formatInr(a.offer.offerPackage)} a year, joining {formatDate(a.offer.joiningDate)}.
          </p>
        )}
      </div>

      <ol aria-label="History" className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
        {a.history.map((h, i) => (
          <li key={i}>
            {APPLICATION_STATUS_LABEL[h.status]} · {formatDate(h.on)}
          </li>
        ))}
      </ol>

      {a.canWithdraw && (
        // Keyed by status, so the form starts fresh if the recruiter moves the application on.
        <ActionForm
          key={a.status}
          action={withdrawAction}
          submitLabel="Withdraw"
          pendingLabel="Withdrawing…"
          submitName={`Withdraw from ${a.title} at ${a.companyName}`}
          fieldLabels={{ applicationId: "Application", confirm: "Confirmation" }}
        >
          <input type="hidden" name="applicationId" value={a.id} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="size-5" />
            <span>Yes, withdraw this application. You can&apos;t apply to this drive again.</span>
          </label>
        </ActionForm>
      )}
    </li>
  );
}
