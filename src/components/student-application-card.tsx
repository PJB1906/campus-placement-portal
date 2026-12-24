/**
 * One of the student's applications: where it stands, its history, any offer, withdrawing, and accepting or declining
 * an open offer. None of these can be undone, so each asks in a window first. The server checks every move again.
 */
import { acceptOfferAction, declineOfferAction, withdrawAction } from "@/app/actions/students";
import { BUTTON, QUIET_BUTTON } from "@/components/button-style";
import { ConfirmForm } from "@/components/confirm-form";
import { Disclosures } from "@/components/disclosure";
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
            <>
              {!a.offer.canAccept && <p>You have accepted another offer, so you can only decline this one.</p>}
              <div className="flex flex-wrap gap-3">
                {a.offer.canAccept && (
                  <ConfirmForm
                    action={acceptOfferAction}
                    fields={{ applicationId: a.id }}
                    label="Accept offer"
                    name={`Accept offer for ${name}`}
                    className={BUTTON.primary}
                    question={`Accept the offer for ${name}?`}
                    answer="Accept offer"
                    pendingLabel="Accepting…"
                    danger={false}
                  >
                    You can&apos;t change your answer afterwards, or apply to more drives.
                  </ConfirmForm>
                )}
                <ConfirmForm
                  action={declineOfferAction}
                  fields={{ applicationId: a.id }}
                  label="Decline offer"
                  name={`Decline offer for ${name}`}
                  className={BUTTON.secondary}
                  question={`Decline the offer for ${name}?`}
                  answer="Decline offer"
                  pendingLabel="Declining…"
                >
                  You can&apos;t change your answer afterwards.
                </ConfirmForm>
              </div>
            </>
          )}
        </div>
      )}

      <Disclosures>
        <JobDescription about={name}>{a.description}</JobDescription>
        {a.canWithdraw && (
          <ConfirmForm
            action={withdrawAction}
            fields={{ applicationId: a.id }}
            label="Withdraw"
            name={`Withdraw from ${name}`}
            className={QUIET_BUTTON}
            question={`Withdraw from ${name}?`}
            answer="Withdraw"
            pendingLabel="Withdrawing…"
          >
            You can&apos;t apply to this drive again.
          </ConfirmForm>
        )}
      </Disclosures>
    </li>
  );
}
