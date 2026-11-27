/**
 * One drive at the officer's college: the job, its rules and its status, with the officer's moves.
 * A requested drive can be approved, rejected or dated; an approved one dated or closed. Rejecting
 * and closing can't be undone, so each must be ticked to confirm (the server checks the tick too).
 * The server checks every move again.
 */
import { approveDriveAction, closeDriveAction, rejectDriveAction, setDriveDateAction } from "@/app/actions/officer";
import { ActionForm } from "@/components/action-form";
import { DateField } from "@/components/fields";
import type { CollegeDriveView } from "@/lib/demo/officer-drives";
import { DRIVE_STATUS_LABEL, formatBranches, formatDate, formatPackageRange } from "@/lib/format";
import { addYear, todayInIndia } from "@/lib/validation";

export function OfficerDriveCard({ drive: d }: { drive: CollegeDriveView }) {
  const name = `${d.title} at ${d.companyName}`;
  const today = todayInIndia();
  const datable = d.status === "REQUESTED" || d.status === "APPROVED";

  return (
    <li className="flex flex-col gap-3 rounded border border-zinc-300 p-3 dark:border-zinc-700">
      <div>
        <h4 className="font-medium">{d.title}</h4>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          {d.companyName} · {d.location} · {formatPackageRange(d.minPackage, d.maxPackage)}
        </p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Minimum CGPA {d.minCgpa > 0 ? d.minCgpa : "none"} · {formatBranches(d.branches)}
        </p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Requested on {formatDate(d.requestedOn)} · {d.applicants === 1 ? "1 applicant" : `${d.applicants} applicants`}
          {d.driveDate && ` · Drive on ${formatDate(d.driveDate)}`}
        </p>
        {/* Announced when it changes: after a move the form that made it is gone or replaced. */}
        <p aria-live="polite">
          Status: <strong data-testid="drive-status">{DRIVE_STATUS_LABEL[d.status]}</strong>
        </p>
      </div>

      {d.status === "REQUESTED" && (
        <>
          <ActionForm
            action={approveDriveAction}
            submitLabel="Approve"
            pendingLabel="Approving…"
            submitName={`Approve ${name}`}
            fieldLabels={{ driveId: "Drive" }}
          >
            <input type="hidden" name="driveId" value={d.id} />
            <p className="text-sm">Approving fixes this job&apos;s package range, minimum CGPA and branches.</p>
          </ActionForm>
          <ActionForm
            action={rejectDriveAction}
            submitLabel="Reject"
            pendingLabel="Rejecting…"
            submitName={`Reject ${name}`}
            fieldLabels={{ driveId: "Drive", confirm: "Confirmation" }}
          >
            <input type="hidden" name="driveId" value={d.id} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" required className="size-5" />
              <span>Yes, reject this drive request. The recruiter can request it again.</span>
            </label>
          </ActionForm>
        </>
      )}

      {datable && (
        // Keyed by status only, so the form starts fresh after a move but keeps its "saved" message.
        <ActionForm
          key={d.status}
          action={setDriveDateAction}
          submitLabel="Save date"
          submitName={`Save date for ${name}`}
          fieldLabels={{ driveId: "Drive", driveDate: "Drive date" }}
        >
          <input type="hidden" name="driveId" value={d.id} />
          <DateField
            name="driveDate"
            label="Drive date"
            min={today}
            max={addYear(today)}
            defaultValue={d.driveDate ?? ""}
            required={false}
            hint="Within the next 12 months. Leave it empty to clear the date."
          />
        </ActionForm>
      )}

      {d.status === "APPROVED" && (
        <ActionForm
          action={closeDriveAction}
          submitLabel="Close"
          pendingLabel="Closing…"
          submitName={`Close ${name}`}
          fieldLabels={{ driveId: "Drive", confirm: "Confirmation" }}
        >
          <input type="hidden" name="driveId" value={d.id} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="size-5" />
            <span>Yes, close this drive. Students can&apos;t apply any more; its applicants carry on.</span>
          </label>
        </ActionForm>
      )}
    </li>
  );
}
