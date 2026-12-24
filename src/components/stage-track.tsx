/**
 * An application's way from applying to accepting. What has happened is one list, with its dates; the stages still
 * ahead are another, so a screen reader never reads out a stage as done that isn't. The two are drawn as one line:
 * downwards, or across where the card is at least 32rem wide, which leaves every stage room for its name and date.
 */
import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { STAGES, type ApplicationStatus } from "@/lib/application-state";
import { APPLICATION_STATUS_LABEL, formatDate } from "@/lib/format";

/** How an application that ends early is marked; every other step it took gets a tick. */
const ENDED: Partial<Record<ApplicationStatus, { icon: IconName; look: string }>> = {
  REJECTED: { icon: "cross", look: "bg-danger-soft text-danger" },
  WITHDRAWN: { icon: "undo", look: "bg-neutral-soft text-neutral" },
  DECLINED: { icon: "undo", look: "bg-neutral-soft text-neutral" },
};

export function StageTrack({
  status,
  history,
}: {
  /** Where the application stands now. */
  status: ApplicationStatus;
  history: { status: ApplicationStatus; on: string }[];
}) {
  // An ended application isn't among the stages, so nothing is ahead of it.
  const reached = STAGES.indexOf(status);
  const ahead = reached === -1 ? [] : STAGES.slice(reached + 1);
  return (
    <div className="@container">
      <div className="flex flex-col text-sm @lg:flex-row">
        <ol
          aria-label="History"
          className="flex min-w-0 basis-0 flex-col @lg:flex-row"
          style={{ flexGrow: history.length }}
        >
          {history.map((step, i) => {
            const ended = ENDED[step.status];
            return (
              <Step
                key={i}
                done={i}
                look={ended?.look ?? "bg-primary text-on-primary"}
                icon={ended?.icon ?? "check"}
                line={i < history.length - 1 ? "bg-primary" : ahead.length > 0 ? "bg-border" : null}
              >
                <span className="font-medium">{APPLICATION_STATUS_LABEL[step.status]}</span>{" "}
                <span className="text-muted @lg:block">{formatDate(step.on)}</span>
              </Step>
            );
          })}
        </ol>
        {ahead.length > 0 && (
          <ol
            aria-label="Stages still ahead"
            className="flex min-w-0 basis-0 flex-col @lg:flex-row"
            style={{ flexGrow: ahead.length }}
          >
            {ahead.map((stage, i) => (
              <Step
                key={stage}
                look="border-2 border-control"
                icon={null}
                line={i < ahead.length - 1 ? "bg-border" : null}
              >
                <span className="text-muted">{APPLICATION_STATUS_LABEL[stage]}</span>
              </Step>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function Step({
  done,
  look,
  icon,
  line,
  children,
}: {
  /** Its place among the steps that have happened, from 0. They light up one after another when the page opens. */
  done?: number;
  look: string;
  icon: IconName | null;
  /** The colour of the line that leads to the next step, or null at the end of the way. */
  line: string | null;
  children: ReactNode;
}) {
  return (
    <li
      className="flex min-w-0 flex-1 basis-0 gap-3 @lg:flex-col @lg:gap-2"
      style={{ "--step": done } as CSSProperties}
    >
      <span aria-hidden="true" className="flex flex-col items-center @lg:flex-row">
        <span
          className={`flex size-6 shrink-0 items-center justify-center rounded-full ${look} ${done === undefined ? "" : "animate-mark"}`}
        >
          {icon && <Icon name={icon} className="size-4" />}
        </span>
        {line && (
          <span
            className={`min-h-4 w-0.5 flex-1 @lg:h-0.5 @lg:min-h-0 @lg:w-auto ${line} ${done === undefined ? "" : "animate-line"}`}
          />
        )}
      </span>
      <span className="min-w-0 pb-3 @lg:pr-2 @lg:pb-0">{children}</span>
    </li>
  );
}
