/**
 * One of the student's applications: where it stands, its history, any offer, withdrawing, and
 * accepting or declining an open offer. Each must be ticked to confirm, as none can be undone (the
 * server checks the tick too). The server checks every move again.
 */
import { acceptOfferAction, declineOfferAction, withdrawAction } from "@/app/actions/students";
import { ActionForm } from "@/components/action-form";
import { Disclosure, Disclosures } from "@/components/disclosure";
import { Confirm } from "@/components/fields";
import { JobDescription } from "@/components/job-facts";
import { OfferLine } from "@/components/offer-line";
import { CARD, CardTop, Facts, type Fact } from "@/components/page-parts";
import { StageTrack } from "@/components/stage-track";
import { ApplicationBadge } from "@/components/status-badge";
import type { StudentApplicationView } from "@/lib/demo/student-applications";
import { formatDate, STUDENT_OFFER_LABEL } from "@/lib/format";

export function StudentApplicationCard({ application: a }: { application: StudentApplicationView }) {
  const name = `${a.title} at ${a.companyName}`;
  const facts: Fact[] = [
    { icon: "building", name: "Company", value: a.companyName },
    { icon: "pin", name: "Location", value: a.location },
    { icon: "send", name: "Applied on", value: `Applied on ${formatDate(a.appliedOn)}` },
  ];
  if (a.driveDate) facts.push({ icon: "calendar", name: "Drive date", value: `Drive on ${formatDate(a.driveDate)}` });

  return (
    <li className={`${CARD} flex flex-col gap-5 p-4 sm:p-6`}>
      <CardTop title={a.title} level={2} status={<ApplicationBadge status={a.status} />}>
        <Facts facts={facts} />
      </CardTop>

      <StageTrack status={a.status} history={a.history} />

      {a.offer && (
        <div className="flex flex-col gap-4 rounded-lg bg-background p-4">
          <OfferLine offer={a.offer} label={STUDENT_OFFER_LABEL[a.offer.status]} />
          {a.offer.status === "OPEN" && (
            <div className="grid gap-4 md:grid-cols-2">
              {a.offer.canAccept ? (
                <div className={`${CARD} p-4`}>
                  <ActionForm
                    action={acceptOfferAction}
                    submitLabel="Accept offer"
                    pendingLabel="Accepting…"
                    submitName={`Accept offer for ${name}`}
                    fieldLabels={{ applicationId: "Application", confirm: "Confirmation" }}
                  >
                    <input type="hidden" name="applicationId" value={a.id} />
                    <Confirm>
                      Yes, accept this offer. You can&apos;t change your answer or apply to more drives.
                    </Confirm>
                  </ActionForm>
                </div>
              ) : (
                <p>You have accepted another offer, so you can only decline this one.</p>
              )}
              <div className={`${CARD} p-4`}>
                <ActionForm
                  action={declineOfferAction}
                  submitLabel="Decline offer"
                  pendingLabel="Declining…"
                  submitName={`Decline offer for ${name}`}
                  tone="secondary"
                  fieldLabels={{ applicationId: "Application", confirm: "Confirmation" }}
                >
                  <input type="hidden" name="applicationId" value={a.id} />
                  <Confirm>Yes, decline this offer. You can&apos;t change your answer.</Confirm>
                </ActionForm>
              </div>
            </div>
          )}
        </div>
      )}

      <Disclosures>
        <JobDescription about={name}>{a.description}</JobDescription>
        {a.canWithdraw && (
          // Keyed by status, so it starts closed and fresh if the recruiter moves the application on.
          <Disclosure key={a.status} label="Withdraw" about={name}>
            <ActionForm
              action={withdrawAction}
              submitLabel="Withdraw"
              pendingLabel="Withdrawing…"
              submitName={`Withdraw from ${name}`}
              tone="danger"
              fieldLabels={{ applicationId: "Application", confirm: "Confirmation" }}
            >
              <input type="hidden" name="applicationId" value={a.id} />
              <Confirm>Yes, withdraw this application. You can&apos;t apply to this drive again.</Confirm>
            </ActionForm>
          </Disclosure>
        )}
      </Disclosures>
    </li>
  );
}
