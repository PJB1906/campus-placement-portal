/**
 * One drive at the officer's college: the job, its rules and its status, with the officer's moves.
 * A requested drive can be approved, rejected or dated; an approved one dated or closed. Rejecting
 * and closing can't be undone, so each must be ticked to confirm (the server checks the tick too).
 * The server checks every move again.
 */
import { approveDriveAction, closeDriveAction, rejectDriveAction, setDriveDateAction } from "@/app/actions/officer";
import { ActionForm } from "@/components/action-form";
import { Disclosure, Disclosures } from "@/components/disclosure";
import { Confirm, DateField } from "@/components/fields";
import { JobDescription, JobFacts } from "@/components/job-facts";
import { CARD, CardTop, type Fact } from "@/components/page-parts";
import { DriveBadge } from "@/components/status-badge";
import type { CollegeDriveView } from "@/lib/demo/officer-drives";
import { formatDate } from "@/lib/format";
import { addYear, todayInIndia } from "@/lib/validation";

export function OfficerDriveCard({ drive: d }: { drive: CollegeDriveView }) {
  const name = `${d.title} at ${d.companyName}`;
  const today = todayInIndia();
  const requested = d.status === "REQUESTED";
  const approved = d.status === "APPROVED";
  const more: Fact[] = [
    { icon: "inbox", name: "Requested on", value: `Requested on ${formatDate(d.requestedOn)}` },
    { icon: "user", name: "Applicants", value: d.applicants === 1 ? "1 applicant" : `${d.applicants} applicants` },
  ];
  if (d.driveDate) more.push({ icon: "calendar", name: "Drive date", value: `Drive on ${formatDate(d.driveDate)}` });

  return (
    <li className={`${CARD} flex flex-col gap-4 p-4 sm:p-5`}>
      <CardTop title={d.title} status={<DriveBadge status={d.status} />}>
        <JobFacts job={d} company={d.companyName} more={more} />
      </CardTop>

      {requested && (
        <ActionForm
          action={approveDriveAction}
          submitLabel="Approve"
          pendingLabel="Approving…"
          submitName={`Approve ${name}`}
          fieldLabels={{ driveId: "Drive" }}
        >
          <input type="hidden" name="driveId" value={d.id} />
          <p>Approving fixes this job&apos;s package range, minimum CGPA and branches.</p>
        </ActionForm>
      )}

      <Disclosures>
        <JobDescription about={name}>{d.description}</JobDescription>

        {(requested || approved) && (
          // Keyed by status only, so the form starts fresh after a move but keeps its "saved" message.
          <Disclosure key={d.status} label={d.driveDate ? "Change the drive date" : "Set a drive date"} about={name}>
            <ActionForm
              action={setDriveDateAction}
              submitLabel="Save date"
              submitName={`Save date for ${name}`}
              tone="secondary"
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
          </Disclosure>
        )}

        {requested && (
          <Disclosure label="Reject" about={name}>
            <ActionForm
              action={rejectDriveAction}
              submitLabel="Reject"
              pendingLabel="Rejecting…"
              submitName={`Reject ${name}`}
              tone="danger"
              fieldLabels={{ driveId: "Drive", confirm: "Confirmation" }}
            >
              <input type="hidden" name="driveId" value={d.id} />
              <Confirm>Yes, reject this drive request. The recruiter can request it again.</Confirm>
            </ActionForm>
          </Disclosure>
        )}

        {approved && (
          <Disclosure label="Close" about={name}>
            <ActionForm
              action={closeDriveAction}
              submitLabel="Close"
              pendingLabel="Closing…"
              submitName={`Close ${name}`}
              tone="danger"
              fieldLabels={{ driveId: "Drive", confirm: "Confirmation" }}
            >
              <input type="hidden" name="driveId" value={d.id} />
              <Confirm>Yes, close this drive. Students can&apos;t apply any more; its applicants carry on.</Confirm>
            </ActionForm>
          </Disclosure>
        )}
      </Disclosures>
    </li>
  );
}
