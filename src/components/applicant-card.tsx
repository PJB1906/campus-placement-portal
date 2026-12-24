/**
 * One applicant to a recruiter's job, with the moves the state machine allows next: the next
 * stage, an offer (package and joining date) after the interview, or a rejection, which must be
 * ticked to confirm (the server checks the tick too). The server checks every move again.
 */
import { changeStageAction, makeOfferAction } from "@/app/actions/applications";
import { ActionForm } from "@/components/action-form";
import { Disclosure, Disclosures } from "@/components/disclosure";
import { Confirm, DateField, NumberField } from "@/components/fields";
import { OfferLine } from "@/components/offer-line";
import { CARD, CardTop, Facts, type Fact } from "@/components/page-parts";
import { ApplicationBadge } from "@/components/status-badge";
import { BRANCH_LABEL, type Branch } from "@/lib/branches";
import type { ApplicantView } from "@/lib/demo/applications";
import { formatPackageRange, OFFER_STATUS_LABEL } from "@/lib/format";

const FORWARD_LABEL: Partial<Record<ApplicantView["status"], string>> = {
  SHORTLISTED: "Shortlist",
  INTERVIEWED: "Mark as interviewed",
};

const STAGE_LABELS = { applicationId: "Application", to: "Stage", confirm: "Confirmation" };
const OFFER_LABELS = { offerPackage: "Offered package", joiningDate: "Joining date", applicationId: "Application" };

function profileFacts(a: ApplicantView): Fact[] {
  const facts: Fact[] = [{ icon: "building", name: "College", value: a.collegeName }];
  if (a.branch === null) return [...facts, { icon: "user", name: "Profile", value: "No profile details yet" }];
  facts.push(
    { icon: "cap", name: "Branch", value: BRANCH_LABEL[a.branch as Branch] ?? a.branch },
    { icon: "star", name: "CGPA", value: `CGPA ${a.cgpa}` },
  );
  if (a.gradYear !== null) {
    facts.push({ icon: "calendar", name: "Graduation year", value: `Graduating ${a.gradYear}` });
  }
  if (a.skills.length > 0) facts.push({ icon: "checklist", name: "Skills", value: `Skills: ${a.skills.join(", ")}` });
  return facts;
}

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

  return (
    <li className={`${CARD} flex flex-col gap-4 p-4 sm:p-6`}>
      <CardTop title={a.studentName} status={<ApplicationBadge status={a.status} />}>
        <Facts facts={profileFacts(a)} />
      </CardTop>

      {a.offer && <OfferLine offer={a.offer} label={OFFER_STATUS_LABEL[a.offer.status]} />}

      {forward && (
        // Keyed by stage, so the form starts fresh once the applicant has moved on.
        <ActionForm
          key={forward}
          action={changeStageAction}
          submitLabel={FORWARD_LABEL[forward]!}
          submitName={`${FORWARD_LABEL[forward]!}: ${a.studentName}`}
          fieldLabels={STAGE_LABELS}
        >
          <input type="hidden" name="applicationId" value={a.id} />
          <input type="hidden" name="to" value={forward} />
        </ActionForm>
      )}

      {a.next.includes("OFFERED") && (
        <ActionForm
          action={makeOfferAction}
          submitLabel="Make offer"
          submitName={`Make offer to ${a.studentName}`}
          pendingLabel="Sending…"
          fieldLabels={OFFER_LABELS}
        >
          <input type="hidden" name="applicationId" value={a.id} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
        <Disclosures>
          <Disclosure key={a.status} label="Reject" about={a.studentName}>
            <ActionForm
              action={changeStageAction}
              submitLabel="Reject"
              submitName={`Reject ${a.studentName}`}
              pendingLabel="Rejecting…"
              tone="danger"
              fieldLabels={STAGE_LABELS}
            >
              <input type="hidden" name="applicationId" value={a.id} />
              <input type="hidden" name="to" value="REJECTED" />
              <Confirm>Yes, reject this applicant. This can&apos;t be undone.</Confirm>
            </ActionForm>
          </Disclosure>
        </Disclosures>
      )}
    </li>
  );
}
