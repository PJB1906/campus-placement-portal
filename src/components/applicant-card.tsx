/**
 * One applicant to a recruiter's job, with the moves the state machine allows next: the next
 * stage, an offer (package and joining date) after the interview, or a rejection, which must be
 * ticked to confirm (the server checks the tick too). The server checks every move again.
 */
import { changeStageAction, makeOfferAction } from "@/app/actions/applications";
import { ActionForm } from "@/components/action-form";
import { DateField, NumberField } from "@/components/fields";
import { BRANCH_LABEL, type Branch } from "@/lib/branches";
import type { ApplicantView } from "@/lib/demo/applications";
import { APPLICATION_STATUS_LABEL, formatDate, formatInr, formatPackageRange, OFFER_STATUS_LABEL } from "@/lib/format";

const FORWARD_LABEL: Partial<Record<ApplicantView["status"], string>> = {
  SHORTLISTED: "Shortlist",
  INTERVIEWED: "Mark as interviewed",
};

const OFFER_LABELS = { offerPackage: "Offered package", joiningDate: "Joining date", applicationId: "Application" };

export function ApplicantCard({
  applicant: a,
  packageRange,
  joiningWindow,
}: {
  applicant: ApplicantView;
  packageRange: { min: number; max: number };
  /** Today and one year from today, in India (YYYY-MM-DD). */
  joiningWindow: { from: string; to: string };
}) {
  const forward = a.next.find((s) => s in FORWARD_LABEL);
  const profile =
    a.branch === null ? "No profile details yet" : `${BRANCH_LABEL[a.branch as Branch] ?? a.branch} · CGPA ${a.cgpa}`;

  return (
    <li className="flex flex-col gap-3 rounded border border-zinc-300 p-3 dark:border-zinc-700">
      <div>
        <p className="font-medium">{a.studentName}</p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          {a.collegeName} · {profile}
        </p>
        {/* Announced when it changes: after a move the form that made it is gone or replaced. */}
        <p aria-live="polite">
          Status: <strong data-testid="application-status">{APPLICATION_STATUS_LABEL[a.status]}</strong>
        </p>
        {a.offer && (
          <p className="text-sm">
            Offer: {formatInr(a.offer.offerPackage)} a year, joining {formatDate(a.offer.joiningDate)} ·{" "}
            {OFFER_STATUS_LABEL[a.offer.status]}
          </p>
        )}
      </div>

      {forward && (
        // Keyed by stage, so the form starts fresh once the applicant has moved on.
        <ActionForm
          key={forward}
          action={changeStageAction}
          submitLabel={FORWARD_LABEL[forward]!}
          fieldLabels={{ applicationId: "Application", to: "Stage" }}
        >
          <input type="hidden" name="applicationId" value={a.id} />
          <input type="hidden" name="to" value={forward} />
        </ActionForm>
      )}

      {a.next.includes("OFFERED") && (
        <ActionForm action={makeOfferAction} submitLabel="Make offer" fieldLabels={OFFER_LABELS}>
          <input type="hidden" name="applicationId" value={a.id} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NumberField
              name="offerPackage"
              label={`${OFFER_LABELS.offerPackage} (₹ a year)`}
              min={1}
              max={100_000_000}
              step={1}
              hint={`The job's range: ${formatPackageRange(packageRange.min, packageRange.max)}.`}
            />
            <DateField
              name="joiningDate"
              label={OFFER_LABELS.joiningDate}
              min={joiningWindow.from}
              max={joiningWindow.to}
              hint="Within the next 12 months."
            />
          </div>
        </ActionForm>
      )}

      {a.next.includes("REJECTED") && (
        <ActionForm
          key={`reject-${a.status}`}
          action={changeStageAction}
          submitLabel="Reject"
          fieldLabels={{ applicationId: "Application", to: "Stage" }}
        >
          <input type="hidden" name="applicationId" value={a.id} />
          <input type="hidden" name="to" value="REJECTED" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required className="size-5" />
            <span>Yes, reject this applicant. This can&apos;t be undone.</span>
          </label>
        </ActionForm>
      )}
    </li>
  );
}
