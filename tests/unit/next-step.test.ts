// The "next step" at the top of each role's overview (src/lib/next-step.ts): what the visitor can do now, or which
// role to log in to when the next move belongs to another one.
import { describe, expect, it } from "vitest";
import type { DriveStatus } from "@/generated/prisma/enums";
import { APPLICATION_STATUSES, totalOf, totalsByStatus, type ApplicationStatus } from "@/lib/application-state";
import { officerNextStep, recruiterNextStep, studentNextStep, type NextStep } from "@/lib/next-step";

const NO_DRIVES = { REQUESTED: 0, APPROVED: 0, REJECTED: 0, CLOSED: 0 };

/** A drive with at most one application: a demo has one student. */
type Drive = { status: DriveStatus; application?: ApplicationStatus };
const applicants = (d: Drive) => (d.application ? [{ status: d.application, count: 1 }] : []);
const job = (href: string, ...drives: Drive[]) => ({
  href,
  drives: drives.map((d) => ({ status: d.status, applicants: applicants(d) })),
});

describe("the officer's next step", () => {
  const step = (drives: Partial<typeof NO_DRIVES>, applications = {}, noApplicants = 0) =>
    officerNextStep({ drives: { ...NO_DRIVES, ...drives }, noApplicants, applications });

  it("is to answer the requests that wait, whatever else is going on", () => {
    expect(step({ REQUESTED: 1 }).title).toBe("1 request is waiting for your answer.");
    expect(step({ REQUESTED: 1 }).link?.label).toBe("Answer the request");
    const two = step({ REQUESTED: 2, APPROVED: 1 }, { ACCEPTED: 1 });
    expect(two.title).toBe("2 requests are waiting for your answer.");
    expect(two.link).toEqual({ href: "/officer/drives", label: "Answer the requests" });
  });

  it("is the recruiter's while no drive is open", () => {
    for (const drives of [{}, { REJECTED: 1, CLOSED: 2 }]) {
      expect(step(drives).title).toBe("No drive is open at your college.");
      expect(step(drives).link?.href).toBe("/login/recruiter");
    }
  });

  it("is the student's once a drive is open and nobody has applied", () => {
    expect(step({ APPROVED: 1 }, {}, 1).link?.href).toBe("/login/student");
    // Also when an earlier application has ended.
    expect(step({ APPROVED: 2 }, { REJECTED: 1 }, 1).link?.href).toBe("/login/student");
  });

  it("is the recruiter's again when the only student has been through every open drive", () => {
    const next = step({ APPROVED: 1 }, { WITHDRAWN: 1 });
    expect(next.title).toBe("Every application at your college has ended.");
    expect(next.link?.href).toBe("/login/recruiter");
  });

  it("is the recruiter's while applications wait for the next stage, even if the drive has closed", () => {
    expect(step({ APPROVED: 1 }, { APPLIED: 1 }).link?.href).toBe("/login/recruiter");
    expect(step({ CLOSED: 1 }, { INTERVIEWED: 1 }).link?.href).toBe("/login/recruiter");
  });

  it("is the student's while an offer waits for an answer", () => {
    expect(step({ APPROVED: 1 }, { OFFERED: 1, APPLIED: 1 }).link?.href).toBe("/login/student");
  });

  it("is the report once an offer has been accepted, whatever became of the other applications", () => {
    // The student is placed, so another application can't lead to a hire any more.
    for (const others of [{ REJECTED: 2 }, { APPLIED: 1 }, { INTERVIEWED: 1 }, { OFFERED: 1 }]) {
      const next = step({ APPROVED: 2 }, { ACCEPTED: 1, ...others });
      expect(next.title).toBe("An offer has been accepted.");
      expect(next.link?.href).toBe("/officer/reports");
    }
  });
});

describe("the recruiter's next step", () => {
  it("is to post a job, with no link because the button for it is on the same page", () => {
    expect(recruiterNextStep([])).toEqual({
      title: "Post your first job.",
      text: expect.stringContaining("drive"),
    });
  });

  it("is to request a drive while the job has none that could bring applicants", () => {
    for (const only of [job("/a"), job("/a", { status: "REJECTED" }, { status: "CLOSED", application: "DECLINED" })]) {
      expect(recruiterNextStep([only]).title).toBe("Your job has no open drive.");
      expect(recruiterNextStep([only]).link?.href).toBe("/a");
    }
  });

  it("leads to the job that can have another drive, not simply to the newest one", () => {
    const next = recruiterNextStep([
      job("/used", { status: "APPROVED", application: "REJECTED" }),
      job("/closed", { status: "CLOSED" }),
    ]);
    expect(next.title).toBe("One of your jobs has no open drive.");
    expect(next.link?.href).toBe("/closed");
  });

  it("is to request a drive for a job that never had one, before going on to the student", () => {
    // The visitor posted it because the open drive didn't fit their student.
    const next = recruiterNextStep([job("/open", { status: "APPROVED" }), job("/new")]);
    expect(next.title).toBe("One of your jobs has no open drive.");
    expect(next.link?.href).toBe("/new");
  });

  it("leaves a job alone whose drives are over while another one is open", () => {
    const next = recruiterNextStep([job("/over", { status: "CLOSED" }), job("/open", { status: "APPROVED" })]);
    expect(next.title).toBe("Students can apply now.");
  });

  it("is the officer's while a request waits, and the student's once a drive is open", () => {
    expect(recruiterNextStep([job("/a", { status: "REQUESTED" })]).link?.href).toBe("/login/officer");
    const open = recruiterNextStep([job("/a", { status: "APPROVED" })]);
    expect(open.title).toBe("Students can apply now.");
    expect(open.link?.href).toBe("/login/student");
  });

  it("is to review new applicants first, on the page of the job they applied to", () => {
    const applied: Drive = { status: "APPROVED", application: "APPLIED" };
    const one = recruiterNextStep([
      job("/later", { status: "APPROVED", application: "INTERVIEWED" }),
      job("/new", applied),
    ]);
    expect(one.title).toBe("1 applicant is waiting for your review.");
    expect(one.link?.href).toBe("/new");
    const two = recruiterNextStep([job("/a", applied), job("/b", applied)]);
    expect(two.title).toBe("2 applicants are waiting for your review.");
    expect(two.link?.href).toBe("/a");
  });

  it("then to take shortlisted and interviewed applicants further", () => {
    const next = recruiterNextStep([
      job("/none", { status: "APPROVED" }),
      job("/a", { status: "APPROVED", application: "SHORTLISTED" }),
      job("/b", { status: "CLOSED", application: "INTERVIEWED" }),
    ]);
    expect(next.title).toBe("2 applicants are between shortlist and offer.");
    expect(next.link?.href).toBe("/a");
  });

  it("is the student's while an offer waits, and the officer's report once one is accepted", () => {
    // The titles count here: an open drive leads to the same login as a waiting offer.
    const waiting = recruiterNextStep([job("/a", { status: "APPROVED", application: "OFFERED" })]);
    expect(waiting.title).toBe("Your offer is waiting for the student's answer.");
    expect(waiting.link?.href).toBe("/login/student");
    const accepted = recruiterNextStep([job("/a", { status: "CLOSED", application: "ACCEPTED" })]);
    expect(accepted.title).toBe("A student has accepted your offer.");
    expect(accepted.link?.href).toBe("/login/officer");
  });

  it("no longer asks to review another application of the student who has accepted an offer", () => {
    for (const application of ["APPLIED", "SHORTLISTED", "INTERVIEWED", "OFFERED"] as const) {
      const accepted: Drive = { status: "APPROVED", application: "ACCEPTED" };
      const next = recruiterNextStep([job("/other", { status: "APPROVED", application }), job("/hired", accepted)]);
      expect(next.title, application).toBe("A student has accepted your offer.");
    }
  });

  it("is to post another job when the only student has been through every open drive", () => {
    for (const application of ["REJECTED", "WITHDRAWN", "DECLINED"] as const) {
      const next = recruiterNextStep([job("/a", { status: "APPROVED", application })]);
      expect(next.title, application).toBe("Every application to your drives has ended.");
      expect(next.text).toContain("Post another job");
      expect(next.link).toBeUndefined();
    }
  });
});

describe("the student's next step", () => {
  const NONE = { count: 0, reasons: [] };
  const step = (over: Partial<Parameters<typeof studentNextStep>[0]>) =>
    studentNextStep({
      profileComplete: true,
      locked: false,
      placed: false,
      eligible: 0,
      ineligible: NONE,
      waiting: 0,
      applications: {},
      ...over,
    });

  it("is to fill in the profile", () => {
    const next = step({ profileComplete: false, waiting: 1 });
    expect(next.title).toBe("Fill in your profile.");
    expect(next.link?.href).toBe("/student/settings");
  });

  it("is to answer an offer before anything else", () => {
    const one = step({ applications: { OFFERED: 1 }, eligible: 3 });
    expect(one.text).toContain("Accept or decline");
    expect(one.link).toEqual({ href: "/student/applications", label: "Answer the offer" });
    const two = step({ applications: { OFFERED: 2 } });
    expect(two.title).toBe("2 offers are waiting for your answer.");
    expect(two.link?.label).toBe("Answer the offers");
  });

  it("is the officer's report once the student is placed", () => {
    expect(step({ placed: true, applications: { ACCEPTED: 1 } }).link?.href).toBe("/login/officer");
  });

  it("is to answer what is still open even when placed: another offer can only be declined", () => {
    const next = step({ placed: true, applications: { ACCEPTED: 1, OFFERED: 1 } });
    expect(next.link?.href).toBe("/student/applications");
    expect(next.text).toContain("only decline");
    expect(next.text).not.toContain("Accept or");
  });

  it("is to look at the drives they can apply to", () => {
    const next = step({ eligible: 1, applications: { APPLIED: 1 } });
    expect(next.title).toBe("1 drive is open to you.");
    expect(next.link?.href).toBe("/student/drives");
  });

  it("is the recruiter's while an application is under way or no drive exists", () => {
    expect(step({ applications: { SHORTLISTED: 1 } }).link?.href).toBe("/login/recruiter");
    expect(step({}).link?.href).toBe("/login/recruiter");
    // Ended applications are not under way.
    expect(step({ applications: { REJECTED: 1, WITHDRAWN: 1, DECLINED: 1 } }).title).toBe(step({}).title);
  });

  it("is the officer's while a drive waits for approval, even if an open one doesn't fit", () => {
    expect(step({ waiting: 1 }).link?.href).toBe("/login/officer");
    // Whether it will fit is not known here (D24), so the text must not promise it.
    expect(step({ waiting: 1 }).text).toContain("if your branch and CGPA fit");
    const both = step({ waiting: 1, ineligible: { count: 1, reasons: ["CGPA_TOO_LOW"] } });
    expect(both.link?.href).toBe("/login/officer");
  });

  it("says what the open drives need when none of them fits, and what can be done about it", () => {
    const one = step({ ineligible: { count: 1, reasons: ["CGPA_TOO_LOW"] } });
    expect(one.title).toBe("1 open drive needs a higher CGPA.");
    expect(one.text).toContain("change your profile");
    expect(one.text).toContain("post a job");
    expect(one.link?.href).toBe("/student/settings");
    const two = step({ locked: true, ineligible: { count: 2, reasons: ["CGPA_TOO_LOW", "BRANCH_NOT_ALLOWED"] } });
    expect(two.title).toBe("2 open drives need a higher CGPA or another branch.");
    // The profile is fixed now. No link: the recruiter's own step would send them straight back.
    expect(two.link).toBeUndefined();
    // A single drive that lacks both needs both.
    const both = step({ ineligible: { count: 1, reasons: ["CGPA_TOO_LOW", "BRANCH_NOT_ALLOWED"] } });
    expect(both.title).toBe("1 open drive needs a higher CGPA and another branch.");
    expect(two.text).not.toContain("change your profile");
    expect(two.text).toContain("post a job");
  });
});

describe("following the steps from one role to the next", () => {
  // Every small demo: up to two jobs with at most one drive each, or one job with a second drive after the first is over.
  type Job = { fits: boolean; drives: Drive[] };
  const DRIVES: Drive[] = [
    { status: "REQUESTED" },
    { status: "REJECTED" },
    ...[undefined, ...APPLICATION_STATUSES].flatMap((application) => [
      { status: "APPROVED" as const, application },
      { status: "CLOSED" as const, application },
    ]),
  ];
  const jobs = (lists: Drive[][]): Job[] => lists.flatMap((drives) => [true, false].map((fits) => ({ fits, drives })));
  const ONE_DRIVE = jobs([[], ...DRIVES.map((d) => [d])]);
  const OVER = DRIVES.filter((d) => d.status === "REJECTED" || d.status === "CLOSED");
  const TWO_DRIVES = jobs(OVER.flatMap((first) => DRIVES.map((second) => [first, second])));
  const DEMOS = [
    [],
    ...[...ONE_DRIVE, ...TWO_DRIVES].map((a) => [a]),
    ...ONE_DRIVE.flatMap((a) => ONE_DRIVE.map((b) => [a, b])),
  ]
    .flatMap((demo) => [true, false].map((profileComplete) => ({ demo, profileComplete })))
    .filter(({ demo, profileComplete }) => {
      const applications = demo.flatMap((j) => j.drives.flatMap((d) => d.application ?? []));
      // Applying takes a profile that fits the job, and a student can accept only one offer.
      return (
        (profileComplete || applications.length === 0) &&
        demo.every((j) => j.fits || j.drives.every((d) => !d.application)) &&
        applications.filter((a) => a === "ACCEPTED").length < 2
      );
    });

  /** The step each role would see in this demo, by the address of its login. */
  function steps({ demo, profileComplete }: (typeof DEMOS)[number]): Record<string, NextStep> {
    const drives = demo.flatMap((j) => j.drives.map((d) => ({ ...d, fits: j.fits })));
    const applications = totalsByStatus(drives.flatMap(applicants));
    const count = (status: DriveStatus) => drives.filter((d) => d.status === status).length;
    const untouched = drives.filter((d) => d.status === "APPROVED" && !d.application);
    const placed = applications.ACCEPTED === 1;
    const unfit = placed ? 0 : untouched.filter((d) => !d.fits).length;
    return {
      "/login/officer": officerNextStep({
        drives: {
          REQUESTED: count("REQUESTED"),
          APPROVED: count("APPROVED"),
          REJECTED: count("REJECTED"),
          CLOSED: count("CLOSED"),
        },
        noApplicants: untouched.length,
        applications,
      }),
      "/login/recruiter": recruiterNextStep(demo.map((j, i) => job(`/recruiter/jobs/${i}`, ...j.drives))),
      "/login/student": studentNextStep({
        profileComplete,
        locked: totalOf(applications) > 0,
        placed,
        eligible: placed ? 0 : untouched.filter((d) => d.fits).length,
        ineligible: { count: unfit, reasons: unfit > 0 ? ["CGPA_TOO_LOW"] : [] },
        waiting: placed ? 0 : count("REQUESTED"),
        applications,
      }),
    };
  }

  it("always leads to a role that has something to do itself, in any small demo", () => {
    expect(DEMOS.length).toBeGreaterThan(1000);
    // A role that only sends the visitor on to the next one has nothing to do. So this also rules out circles.
    const passedOn = DEMOS.flatMap((world) => {
      const step = steps(world);
      return Object.keys(step).flatMap((from) => {
        const to = step[from]?.link?.href ?? "";
        const then = step[to]?.link?.href ?? "";
        return step[then] ? [{ world, path: [from, to, then] }] : [];
      });
    });
    expect(passedOn).toEqual([]);
  });
});

describe("every step", () => {
  it("names its link after where it leads, and never with the words of a menu link on the same page", () => {
    // Two links with one name on a page that lead to different places confuse everyone.
    const student = {
      profileComplete: true,
      locked: false,
      placed: false,
      ineligible: { count: 0, reasons: [] },
      waiting: 0,
    };
    const steps = [
      officerNextStep({ drives: { ...NO_DRIVES, REQUESTED: 1 }, noApplicants: 0, applications: {} }),
      officerNextStep({ drives: { ...NO_DRIVES, APPROVED: 1 }, noApplicants: 0, applications: { ACCEPTED: 1 } }),
      recruiterNextStep([job("/a")]),
      recruiterNextStep([job("/a", { status: "APPROVED", application: "APPLIED" })]),
      studentNextStep({ ...student, eligible: 1, applications: {} }),
      studentNextStep({ ...student, eligible: 0, applications: { OFFERED: 1 } }),
    ];
    const menu = ["Drive requests", "Applications", "Reports", "Find drives", "Your applications", "Post a job"];
    for (const { link } of steps) {
      expect(link?.label).toBeTruthy();
      for (const name of menu) expect(link!.label.toLowerCase()).not.toContain(name.toLowerCase());
    }
  });
});
