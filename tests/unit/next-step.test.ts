// The "next step" at the top of each role's overview (src/lib/next-step.ts): what the visitor can do now, or which
// role to log in to when the next move belongs to another one.
import { describe, expect, it } from "vitest";
import { officerNextStep, recruiterNextStep, studentNextStep } from "@/lib/next-step";

const NO_DRIVES = { REQUESTED: 0, APPROVED: 0, REJECTED: 0, CLOSED: 0 };
const JOB = "/recruiter/jobs/8f3a2c1e-0000-4000-8000-000000000001";

describe("the officer's next step", () => {
  const step = (drives: Partial<typeof NO_DRIVES>, applications = {}) =>
    officerNextStep({ drives: { ...NO_DRIVES, ...drives }, applications });

  it("is to answer the requests that wait, whatever else is going on", () => {
    expect(step({ REQUESTED: 1 }).title).toBe("1 request is waiting for your answer.");
    const two = step({ REQUESTED: 2, APPROVED: 1 }, { ACCEPTED: 1 });
    expect(two.title).toBe("2 requests are waiting for your answer.");
    expect(two.link?.href).toBe("/officer/drives");
  });

  it("is the recruiter's while no drive is open", () => {
    expect(step({}).link?.href).toBe("/login/recruiter");
    expect(step({ REJECTED: 1, CLOSED: 2 }).link?.href).toBe("/login/recruiter");
  });

  it("is the student's once a drive is open and nobody has applied", () => {
    expect(step({ APPROVED: 1 }).link?.href).toBe("/login/student");
  });

  it("is the recruiter's while applications wait for the next stage, even if the drive has closed", () => {
    expect(step({ APPROVED: 1 }, { APPLIED: 1 }).link?.href).toBe("/login/recruiter");
    expect(step({ CLOSED: 1 }, { INTERVIEWED: 1 }).link?.href).toBe("/login/recruiter");
  });

  it("is the student's while an offer waits for an answer", () => {
    expect(step({ APPROVED: 1 }, { OFFERED: 1, APPLIED: 1 }).link?.href).toBe("/login/student");
  });

  it("is the report once an offer has been accepted", () => {
    expect(step({ APPROVED: 1 }, { ACCEPTED: 1, REJECTED: 2 }).link?.href).toBe("/officer/reports");
  });
});

describe("the recruiter's next step", () => {
  const step = (over: Partial<Parameters<typeof recruiterNextStep>[0]>) =>
    recruiterNextStep({ jobs: 1, drives: [], applications: {}, reviewHref: null, jobHref: JOB, ...over });

  it("is to post a job, with no link because the button for it is on the same page", () => {
    expect(step({ jobs: 0, jobHref: null })).toEqual({
      title: "Post your first job.",
      text: expect.stringContaining("drive"),
    });
  });

  it("is to request a drive while the job has none that could bring applicants", () => {
    expect(step({}).link?.href).toBe(JOB);
    expect(step({ drives: ["REJECTED", "CLOSED"] }).link?.href).toBe(JOB);
  });

  it("is the officer's while a request waits, and the student's once a drive is open", () => {
    expect(step({ drives: ["REQUESTED"] }).link?.href).toBe("/login/officer");
    expect(step({ drives: ["APPROVED"] }).link?.href).toBe("/login/student");
  });

  it("is to review new applicants first, on the page of the job they applied to", () => {
    const one = step({ drives: ["APPROVED"], applications: { APPLIED: 1, OFFERED: 1 }, reviewHref: JOB });
    expect(one.title).toBe("1 applicant is waiting for your review.");
    expect(one.link?.href).toBe(JOB);
    const two = step({ drives: ["APPROVED"], applications: { APPLIED: 2 }, reviewHref: JOB });
    expect(two.title).toBe("2 applicants are waiting for your review.");
  });

  it("then to take shortlisted and interviewed applicants further", () => {
    const next = step({ drives: ["APPROVED"], applications: { SHORTLISTED: 1, INTERVIEWED: 1 }, reviewHref: JOB });
    expect(next.title).toBe("2 applicants are between shortlist and offer.");
    expect(next.link?.href).toBe(JOB);
  });

  it("is the student's while an offer waits, and the officer's report once one is accepted", () => {
    // The titles count here: an open drive leads to the same login as a waiting offer.
    const waiting = step({ drives: ["APPROVED"], applications: { OFFERED: 1 } });
    expect(waiting.title).toBe("Your offer is waiting for the student's answer.");
    expect(waiting.link?.href).toBe("/login/student");
    const accepted = step({ drives: ["CLOSED"], applications: { ACCEPTED: 1 } });
    expect(accepted.title).toBe("A student has accepted your offer.");
    expect(accepted.link?.href).toBe("/login/officer");
  });
});

describe("the student's next step", () => {
  const step = (over: Partial<Parameters<typeof studentNextStep>[0]>) =>
    studentNextStep({ profileComplete: true, placed: false, eligible: 0, waiting: 0, applications: {}, ...over });

  it("is to fill in the profile, with no link because the form is on the same page", () => {
    const next = step({ profileComplete: false, waiting: 1 });
    expect(next.title).toBe("Fill in your profile.");
    expect(next.link).toBeUndefined();
  });

  it("is to answer an offer before anything else", () => {
    expect(step({ applications: { OFFERED: 1 }, eligible: 3 }).link?.href).toBe("/student/applications");
    expect(step({ applications: { OFFERED: 2 } }).title).toBe("2 offers are waiting for your answer.");
  });

  it("is the officer's report once the student is placed", () => {
    expect(step({ placed: true, applications: { ACCEPTED: 1 } }).link?.href).toBe("/login/officer");
  });

  it("is to answer what is still open even when placed: another offer can only be declined", () => {
    expect(step({ placed: true, applications: { ACCEPTED: 1, OFFERED: 1 } }).link?.href).toBe("/student/applications");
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

  it("is the officer's while a drive waits for approval", () => {
    expect(step({ waiting: 1 }).link?.href).toBe("/login/officer");
  });
});

describe("every step", () => {
  it("names its link after where it leads, and never with the words of a menu link on the same page", () => {
    // Two links with one name on a page that lead to different places confuse everyone.
    const steps = [
      officerNextStep({ drives: { ...NO_DRIVES, REQUESTED: 1 }, applications: {} }),
      officerNextStep({ drives: { ...NO_DRIVES, APPROVED: 1 }, applications: { ACCEPTED: 1 } }),
      recruiterNextStep({ jobs: 1, drives: [], applications: {}, reviewHref: null, jobHref: JOB }),
      studentNextStep({ profileComplete: true, placed: false, eligible: 1, waiting: 0, applications: {} }),
      studentNextStep({ profileComplete: true, placed: false, eligible: 0, waiting: 0, applications: { OFFERED: 1 } }),
    ];
    const menu = ["Drive requests", "Applications", "Reports", "Find drives", "Your applications", "Post a job"];
    for (const { link } of steps) {
      expect(link?.label).toBeTruthy();
      for (const name of menu) expect(link!.label.toLowerCase()).not.toContain(name.toLowerCase());
    }
  });
});
