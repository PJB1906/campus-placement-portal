/**
 * The status of an application, a drive or an offer. The colours keep one meaning in the whole app: blue is under way,
 * amber waits for someone's answer, green went well, red was turned down, grey ended without a result. Each status
 * also has its own icon and its name, so nothing depends on the colour alone.
 */
import { Icon, type IconName } from "@/components/icons";
import type { ApplicationStatus, DriveStatus, OfferStatus } from "@/generated/prisma/enums";
import { APPLICATION_STATUS_LABEL, DRIVE_STATUS_LABEL } from "@/lib/format";

const TONE = {
  underWay: "bg-primary-soft text-primary-strong",
  waiting: "bg-warning-soft text-warning",
  good: "bg-success-soft text-success",
  bad: "bg-danger-soft text-danger",
  ended: "bg-neutral-soft text-neutral",
};
type Look = { tone: keyof typeof TONE; icon: IconName };

const APPLICATION: Record<ApplicationStatus, Look> = {
  APPLIED: { tone: "underWay", icon: "send" },
  SHORTLISTED: { tone: "underWay", icon: "star" },
  INTERVIEWED: { tone: "underWay", icon: "chat" },
  OFFERED: { tone: "waiting", icon: "letter" },
  ACCEPTED: { tone: "good", icon: "check" },
  DECLINED: { tone: "ended", icon: "undo" },
  REJECTED: { tone: "bad", icon: "cross" },
  WITHDRAWN: { tone: "ended", icon: "undo" },
};

const DRIVE: Record<DriveStatus, Look> = {
  REQUESTED: { tone: "waiting", icon: "clock" },
  APPROVED: { tone: "good", icon: "check" },
  REJECTED: { tone: "bad", icon: "cross" },
  CLOSED: { tone: "ended", icon: "lock" },
};

const OFFER: Record<OfferStatus, Look> = {
  OPEN: { tone: "waiting", icon: "clock" },
  ACCEPTED: { tone: "good", icon: "check" },
  DECLINED: { tone: "ended", icon: "undo" },
};

function Badge({ look, label, testId }: { look: Look; label: string; testId?: string }) {
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${TONE[look.tone]}`}
    >
      <Icon name={look.icon} className="size-4" />
      {label}
    </span>
  );
}

export function ApplicationBadge({
  status,
  testId = "application-status",
}: {
  status: ApplicationStatus;
  /** Another name where a page shows a status that another page is about: Next can keep both in the document. */
  testId?: string;
}) {
  return <Badge look={APPLICATION[status]} label={APPLICATION_STATUS_LABEL[status]} testId={testId} />;
}

export function DriveBadge({ status }: { status: DriveStatus }) {
  return <Badge look={DRIVE[status]} label={DRIVE_STATUS_LABEL[status]} testId="drive-status" />;
}

/** The student and the recruiter read an offer's status in different words, so the page gives the label. */
export function OfferBadge({ status, label }: { status: OfferStatus; label: string }) {
  return <Badge look={OFFER[status]} label={label} testId="offer-status" />;
}
