import { describe, expect, it } from "vitest";
import {
  APPLICATION_STATUSES,
  InvalidTransitionError,
  allowedNextStatuses,
  assertTransition,
  canTransition,
  isTerminal,
  totalOf,
  totalsByStatus,
  type ActorRole,
  type ApplicationStatus,
} from "@/lib/application-state";

// Expected values come from the acceptance criteria (application state machine), written out by hand here
// on purpose so the tests do not mirror the implementation's own table.

const STATUSES: ApplicationStatus[] = [
  "APPLIED",
  "SHORTLISTED",
  "INTERVIEWED",
  "OFFERED",
  "ACCEPTED",
  "DECLINED",
  "REJECTED",
  "WITHDRAWN",
];
const ACTORS: ActorRole[] = ["STUDENT", "RECRUITER", "OFFICER"];

type Triple = [from: ApplicationStatus, to: ApplicationStatus, actor: ActorRole];

const ALLOWED: Triple[] = [
  ["APPLIED", "SHORTLISTED", "RECRUITER"],
  ["APPLIED", "REJECTED", "RECRUITER"],
  ["APPLIED", "WITHDRAWN", "STUDENT"],
  ["SHORTLISTED", "INTERVIEWED", "RECRUITER"],
  ["SHORTLISTED", "REJECTED", "RECRUITER"],
  ["SHORTLISTED", "WITHDRAWN", "STUDENT"],
  ["INTERVIEWED", "OFFERED", "RECRUITER"],
  ["INTERVIEWED", "REJECTED", "RECRUITER"],
  ["INTERVIEWED", "WITHDRAWN", "STUDENT"],
  ["OFFERED", "ACCEPTED", "STUDENT"],
  ["OFFERED", "DECLINED", "STUDENT"],
];

const key = ([from, to, actor]: Triple) => `${from}->${to} by ${actor}`;
const allowedKeys = new Set(ALLOWED.map(key));

const ALL_TRIPLES: Triple[] = STATUSES.flatMap((from) =>
  STATUSES.flatMap((to) => ACTORS.map((actor): Triple => [from, to, actor])),
);
const FORBIDDEN: Triple[] = ALL_TRIPLES.filter((t) => !allowedKeys.has(key(t)));

describe("APPLICATION_STATUSES", () => {
  it("lists exactly the eight statuses in pipeline order", () => {
    expect([...APPLICATION_STATUSES]).toEqual(STATUSES);
  });
});

describe("test grid sanity", () => {
  it("covers 8 x 8 x 3 combinations, 11 allowed and 181 forbidden", () => {
    expect(ALL_TRIPLES).toHaveLength(192);
    expect(allowedKeys.size).toBe(11);
    expect(FORBIDDEN).toHaveLength(181);
  });
});

describe("canTransition: allowed transitions", () => {
  it.each(ALLOWED)("allows %s -> %s by %s", (from, to, actor) => {
    expect(canTransition(from, to, actor)).toBe(true);
  });
});

describe("canTransition: every other combination is forbidden", () => {
  it.each(FORBIDDEN)("forbids %s -> %s by %s", (from, to, actor) => {
    expect(canTransition(from, to, actor)).toBe(false);
  });
});

describe("canTransition: named forbidden cases", () => {
  const cases: [label: string, triple: Triple][] = [
    ["self-transition APPLIED", ["APPLIED", "APPLIED", "RECRUITER"]],
    ["self-transition OFFERED", ["OFFERED", "OFFERED", "STUDENT"]],
    ["skip APPLIED -> INTERVIEWED", ["APPLIED", "INTERVIEWED", "RECRUITER"]],
    ["skip APPLIED -> OFFERED", ["APPLIED", "OFFERED", "RECRUITER"]],
    ["skip SHORTLISTED -> OFFERED", ["SHORTLISTED", "OFFERED", "RECRUITER"]],
    ["backwards SHORTLISTED -> APPLIED", ["SHORTLISTED", "APPLIED", "RECRUITER"]],
    ["backwards OFFERED -> INTERVIEWED", ["OFFERED", "INTERVIEWED", "RECRUITER"]],
    ["out of ACCEPTED", ["ACCEPTED", "DECLINED", "STUDENT"]],
    ["out of DECLINED", ["DECLINED", "ACCEPTED", "STUDENT"]],
    ["out of REJECTED", ["REJECTED", "SHORTLISTED", "RECRUITER"]],
    ["out of WITHDRAWN", ["WITHDRAWN", "APPLIED", "STUDENT"]],
    ["reject after offer", ["OFFERED", "REJECTED", "RECRUITER"]],
    ["withdraw after offer", ["OFFERED", "WITHDRAWN", "STUDENT"]],
    ["student shortlisting", ["APPLIED", "SHORTLISTED", "STUDENT"]],
    ["student offering", ["INTERVIEWED", "OFFERED", "STUDENT"]],
    ["student rejecting", ["APPLIED", "REJECTED", "STUDENT"]],
    ["recruiter withdrawing", ["APPLIED", "WITHDRAWN", "RECRUITER"]],
    ["recruiter accepting", ["OFFERED", "ACCEPTED", "RECRUITER"]],
    ["recruiter declining", ["OFFERED", "DECLINED", "RECRUITER"]],
    ["officer shortlisting", ["APPLIED", "SHORTLISTED", "OFFICER"]],
    ["officer accepting", ["OFFERED", "ACCEPTED", "OFFICER"]],
    ["officer withdrawing", ["APPLIED", "WITHDRAWN", "OFFICER"]],
  ];

  it.each(cases)("forbids %s", (_label, [from, to, actor]) => {
    expect(canTransition(from, to, actor)).toBe(false);
  });

  it("forbids every transition by OFFICER", () => {
    for (const from of STATUSES) {
      for (const to of STATUSES) {
        expect(canTransition(from, to, "OFFICER"), `${from}->${to}`).toBe(false);
      }
    }
  });
});

describe("assertTransition", () => {
  it.each(ALLOWED)("does not throw for %s -> %s by %s", (from, to, actor) => {
    expect(() => assertTransition(from, to, actor)).not.toThrow();
  });

  it.each(FORBIDDEN)("throws InvalidTransitionError for %s -> %s by %s", (from, to, actor) => {
    expect(() => assertTransition(from, to, actor)).toThrow(InvalidTransitionError);
  });

  it("sets from, to and actor on the error and names both statuses in the message", () => {
    let caught: unknown;
    try {
      assertTransition("APPLIED", "OFFERED", "RECRUITER");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(InvalidTransitionError);
    expect(caught).toBeInstanceOf(Error);
    const error = caught as InvalidTransitionError;
    expect(error.from).toBe("APPLIED");
    expect(error.to).toBe("OFFERED");
    expect(error.actor).toBe("RECRUITER");
    expect(error.message).toContain("APPLIED");
    expect(error.message).toContain("OFFERED");
  });

  it("reports the wrong actor on the error for a valid edge", () => {
    let caught: unknown;
    try {
      assertTransition("OFFERED", "ACCEPTED", "OFFICER");
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(InvalidTransitionError);
    const error = caught as InvalidTransitionError;
    expect(error.from).toBe("OFFERED");
    expect(error.to).toBe("ACCEPTED");
    expect(error.actor).toBe("OFFICER");
  });
});

describe("allowedNextStatuses", () => {
  const sorted = (list: ApplicationStatus[]) => [...list].sort();

  it.each<[ApplicationStatus, ActorRole, ApplicationStatus[]]>([
    ["APPLIED", "RECRUITER", ["SHORTLISTED", "REJECTED"]],
    ["APPLIED", "STUDENT", ["WITHDRAWN"]],
    ["APPLIED", "OFFICER", []],
    ["SHORTLISTED", "RECRUITER", ["INTERVIEWED", "REJECTED"]],
    ["INTERVIEWED", "RECRUITER", ["OFFERED", "REJECTED"]],
    ["INTERVIEWED", "STUDENT", ["WITHDRAWN"]],
    ["OFFERED", "STUDENT", ["ACCEPTED", "DECLINED"]],
    ["OFFERED", "RECRUITER", []],
    ["ACCEPTED", "STUDENT", []],
    ["REJECTED", "RECRUITER", []],
    ["WITHDRAWN", "STUDENT", []],
  ])("%s by %s -> %j", (from, actor, expected) => {
    expect(sorted(allowedNextStatuses(from, actor))).toEqual(sorted(expected));
  });

  it("agrees with the allowed list for every status and actor", () => {
    for (const from of STATUSES) {
      for (const actor of ACTORS) {
        const expected = ALLOWED.filter(([f, , a]) => f === from && a === actor).map(([, to]) => to);
        expect(sorted(allowedNextStatuses(from, actor)), `${from} by ${actor}`).toEqual(sorted(expected));
      }
    }
  });
});

describe("isTerminal", () => {
  it.each<[ApplicationStatus, boolean]>([
    ["APPLIED", false],
    ["SHORTLISTED", false],
    ["INTERVIEWED", false],
    ["OFFERED", false],
    ["ACCEPTED", true],
    ["DECLINED", true],
    ["REJECTED", true],
    ["WITHDRAWN", true],
  ])("%s -> %s", (status, expected) => {
    expect(isTerminal(status)).toBe(expected);
  });
});

describe("adding up counts by status", () => {
  it("adds rows of the same status and leaves out a status with none", () => {
    expect(
      totalsByStatus([
        { status: "APPLIED", count: 2 },
        { status: "OFFERED", count: 1 },
        { status: "APPLIED", count: 3 },
      ]),
    ).toEqual({ APPLIED: 5, OFFERED: 1 });
    expect(totalsByStatus([])).toEqual({});
  });

  it("adds up to all applications, and to none without any", () => {
    expect(totalOf({ APPLIED: 5, OFFERED: 1, WITHDRAWN: 2 })).toBe(8);
    expect(totalOf({})).toBe(0);
  });
});
