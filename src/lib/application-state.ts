/**
 * The application state machine. This is the only place that decides whether
 * an application may move from one status to another, and who may move it.
 *
 *   APPLIED -> SHORTLISTED -> INTERVIEWED -> OFFERED -> ACCEPTED | DECLINED
 *   REJECTED (by the recruiter) from any stage before OFFERED
 *   WITHDRAWN (by the student) from any stage before OFFERED
 *
 * No other transitions exist. Every status change in the app and the seed must call
 * `assertTransition` and write an ApplicationEvent in the same database transaction.
 */

export const APPLICATION_STATUSES = [
  "APPLIED",
  "SHORTLISTED",
  "INTERVIEWED",
  "OFFERED",
  "ACCEPTED",
  "DECLINED",
  "REJECTED",
  "WITHDRAWN",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** The way from applying to an accepted offer. The other statuses end an application before that. */
export const STAGES: readonly ApplicationStatus[] = ["APPLIED", "SHORTLISTED", "INTERVIEWED", "OFFERED", "ACCEPTED"];

export type ActorRole = "STUDENT" | "RECRUITER" | "OFFICER";

type Edge = { to: ApplicationStatus; actor: ActorRole };

const RECRUITER_STAGE_EXITS = (next: ApplicationStatus): Edge[] => [
  { to: next, actor: "RECRUITER" },
  { to: "REJECTED", actor: "RECRUITER" },
  { to: "WITHDRAWN", actor: "STUDENT" },
];

// The complete list of allowed moves. Anything not listed here is forbidden.
const TRANSITIONS: Record<ApplicationStatus, readonly Edge[]> = {
  APPLIED: RECRUITER_STAGE_EXITS("SHORTLISTED"),
  SHORTLISTED: RECRUITER_STAGE_EXITS("INTERVIEWED"),
  INTERVIEWED: RECRUITER_STAGE_EXITS("OFFERED"),
  OFFERED: [
    { to: "ACCEPTED", actor: "STUDENT" },
    { to: "DECLINED", actor: "STUDENT" },
  ],
  ACCEPTED: [],
  DECLINED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: ApplicationStatus,
    readonly to: ApplicationStatus,
    readonly actor: ActorRole,
  ) {
    super(`A ${actor} cannot move an application from ${from} to ${to}.`);
    this.name = "InvalidTransitionError";
  }
}

export function canTransition(from: ApplicationStatus, to: ApplicationStatus, actor: ActorRole): boolean {
  return TRANSITIONS[from].some((edge) => edge.to === to && edge.actor === actor);
}

export function assertTransition(from: ApplicationStatus, to: ApplicationStatus, actor: ActorRole): void {
  if (!canTransition(from, to, actor)) throw new InvalidTransitionError(from, to, actor);
}

export function allowedNextStatuses(from: ApplicationStatus, actor: ActorRole): ApplicationStatus[] {
  return TRANSITIONS[from].filter((edge) => edge.actor === actor).map((edge) => edge.to);
}

export function isTerminal(status: ApplicationStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

/** How many applications are in each status. A status with none is left out. */
export type StatusCounts = Partial<Record<ApplicationStatus, number>>;

export function totalsByStatus(rows: { status: ApplicationStatus; count: number }[]): StatusCounts {
  const totals: StatusCounts = {};
  for (const { status, count } of rows) totals[status] = (totals[status] ?? 0) + count;
  return totals;
}

/** All applications together, whatever their status. */
export function totalOf(counts: StatusCounts): number {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}
