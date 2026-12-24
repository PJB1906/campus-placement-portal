/**
 * What a visitor can do next, shown at the top of each role's overview. In a demo one person plays all three roles
 * (D16), so when the next move belongs to another role, the step leads to that role's login. That role must then have
 * something to do itself, and not only send the visitor on (a unit test tries every small demo). Each function uses
 * only what its role can see on its own pages.
 *
 * A demo has one student, who can apply to a drive only once and accept only one offer. So a drive that has had an
 * application is used up, even while it is still approved, and an accepted offer settles all other applications.
 */
import type { DriveStatus } from "@/generated/prisma/enums";
import { totalsByStatus, type ApplicationStatus, type StatusCounts } from "@/lib/application-state";
import { ROLE_LOGIN, ROLE_SETTINGS } from "@/lib/auth/routes";
import type { EligibilityReason } from "@/lib/eligibility";
import { formatNeeds } from "@/lib/format";

export type NextStep = { title: string; text: string; link?: { href: string; label: string } };

const AS_OFFICER = { href: ROLE_LOGIN.OFFICER, label: "Log in as officer" };
const AS_RECRUITER = { href: ROLE_LOGIN.RECRUITER, label: "Log in as recruiter" };
const AS_STUDENT = { href: ROLE_LOGIN.STUDENT, label: "Log in as student" };

/** Applications that wait for the recruiter's next move. */
export function underWay(applications: StatusCounts): number {
  return (applications.APPLIED ?? 0) + (applications.SHORTLISTED ?? 0) + (applications.INTERVIEWED ?? 0);
}

const isAre = (n: number, one: string, many: string) => (n === 1 ? `1 ${one} is` : `${n} ${many} are`);

export function officerNextStep({
  drives,
  noApplicants,
  applications,
}: {
  drives: Record<DriveStatus, number>;
  /** Approved drives that nobody has applied to. */
  noApplicants: number;
  applications: StatusCounts;
}): NextStep {
  if (drives.REQUESTED > 0) {
    return {
      title: `${isAre(drives.REQUESTED, "request", "requests")} waiting for your answer.`,
      text: "Students can't see a drive before you approve it.",
      link: { href: "/officer/drives", label: drives.REQUESTED === 1 ? "Answer the request" : "Answer the requests" },
    };
  }
  if (applications.ACCEPTED) {
    return {
      title: "An offer has been accepted.",
      text: "It now counts towards your college's placement rate and packages.",
      link: { href: "/officer/reports", label: "See the placement report" },
    };
  }
  if (applications.OFFERED) {
    return {
      title: "An offer is waiting for the student's answer.",
      text: "In this demo you play the student too.",
      link: AS_STUDENT,
    };
  }
  if (underWay(applications) > 0) {
    return {
      title: "An application is waiting for the recruiter.",
      text: "The recruiter shortlists, interviews and makes offers. In this demo you play that role too.",
      link: AS_RECRUITER,
    };
  }
  if (noApplicants > 0) {
    return {
      title: "Your college has an open drive.",
      text: "Students whose branch and CGPA fit can apply. In this demo you play the student too.",
      link: AS_STUDENT,
    };
  }
  if (drives.APPROVED > 0) {
    return {
      title: "Every application at your college has ended.",
      text: "A student can apply to a drive only once, so the recruiter has to request another one. In this demo you play the recruiter too.",
      link: AS_RECRUITER,
    };
  }
  return {
    title: "No drive is open at your college.",
    text: "A recruiter has to post a job and request a drive here first. In this demo you play the recruiter too.",
    link: AS_RECRUITER,
  };
}

/** A job as its recruiter sees it: its page, and each of its drives with the number of applicants in each status. */
export type JobProgress = {
  href: string;
  drives: { status: DriveStatus; applicants: { status: ApplicationStatus; count: number }[] }[];
};

const applicantsOf = (job: JobProgress) => totalsByStatus(job.drives.flatMap((d) => d.applicants));

export function recruiterNextStep(jobs: JobProgress[]): NextStep {
  if (jobs.length === 0) {
    return { title: "Post your first job.", text: "Then request a drive at a college, so its students can apply." };
  }
  const drives = jobs.flatMap((job) => job.drives);
  const applications = totalsByStatus(drives.flatMap((d) => d.applicants));

  if (applications.ACCEPTED) {
    return {
      title: "A student has accepted your offer.",
      text: "The placement officer's report counts it. In this demo you play the officer too.",
      link: AS_OFFICER,
    };
  }
  const toReview = jobs.find((job) => applicantsOf(job).APPLIED);
  if (toReview) {
    return {
      title: `${isAre(applications.APPLIED ?? 0, "applicant", "applicants")} waiting for your review.`,
      text: "Shortlist or reject them on the job's page.",
      link: { href: toReview.href, label: "Open the applicants" },
    };
  }
  const toTakeFurther = jobs.find((job) => underWay(applicantsOf(job)) > 0);
  if (toTakeFurther) {
    return {
      title: `${isAre(underWay(applications), "applicant", "applicants")} between shortlist and offer.`,
      text: "Mark them as interviewed, or make them an offer, on the job's page.",
      link: { href: toTakeFurther.href, label: "Open the applicants" },
    };
  }
  if (applications.OFFERED) {
    return {
      title: "Your offer is waiting for the student's answer.",
      text: "In this demo you play the student too.",
      link: AS_STUDENT,
    };
  }
  if (drives.some((d) => d.status === "REQUESTED")) {
    return {
      title: "Your drive request is waiting for the college.",
      text: "Students can't apply before the placement officer approves it. In this demo you play the officer too.",
      link: AS_OFFICER,
    };
  }

  const requestDrive = (job: JobProgress): NextStep => ({
    title: jobs.length === 1 ? "Your job has no open drive." : "One of your jobs has no open drive.",
    text: "Open the job and request a drive at a college, so its students can apply.",
    link: { href: job.href, label: "Open the job" },
  });
  const neverRequested = jobs.find((job) => job.drives.length === 0);
  if (neverRequested) return requestDrive(neverRequested);
  if (drives.some((d) => d.status === "APPROVED" && d.applicants.length === 0)) {
    return {
      title: "Students can apply now.",
      text: "A college has approved your drive. In this demo you play the student too. If their branch or CGPA doesn't fit, post another job.",
      link: AS_STUDENT,
    };
  }
  const noneOpen = jobs.find((job) => job.drives.every((d) => d.status !== "APPROVED"));
  if (noneOpen) return requestDrive(noneOpen);
  return {
    title: "Every application to your drives has ended.",
    text: "A student can apply to a drive only once. Post another job and request a drive for it.",
  };
}

export function studentNextStep({
  profileComplete,
  locked,
  placed,
  eligible,
  ineligible,
  waiting,
  applications,
}: {
  profileComplete: boolean;
  /** Branch and CGPA are fixed, because the student has applied to a drive. */
  locked: boolean;
  /** Has accepted an offer. */
  placed: boolean;
  /** Drives the student can apply to now. */
  eligible: number;
  /** Open drives that need a branch or CGPA the student doesn't have. */
  ineligible: { count: number; reasons: EligibilityReason[] };
  /** Drives at the college that the officer hasn't answered yet. */
  waiting: number;
  applications: StatusCounts;
}): NextStep {
  if (!profileComplete) {
    return {
      title: "Fill in your profile.",
      text: "Your branch and CGPA decide which drives you can apply to.",
      link: { href: ROLE_SETTINGS.STUDENT, label: "Fill it in" },
    };
  }
  if (applications.OFFERED) {
    return {
      title: `${isAre(applications.OFFERED, "offer", "offers")} waiting for your answer.`,
      text: placed
        ? "You have accepted another offer, so you can only decline."
        : "Accept or decline. You can't change your answer afterwards.",
      link: {
        href: "/student/applications",
        label: applications.OFFERED === 1 ? "Answer the offer" : "Answer the offers",
      },
    };
  }
  if (placed) {
    return {
      title: "You have accepted an offer.",
      text: "The placement officer's report now counts you. In this demo you play the officer too.",
      link: AS_OFFICER,
    };
  }
  if (eligible > 0) {
    return {
      title: `${isAre(eligible, "drive", "drives")} open to you.`,
      text: "Your branch and CGPA fit. Applying takes one click.",
      link: { href: "/student/drives", label: "See what is open" },
    };
  }
  if (underWay(applications) > 0) {
    return {
      title: "Your application is with the recruiter.",
      text: "They decide on the next stage. In this demo you play the recruiter too.",
      link: AS_RECRUITER,
    };
  }
  if (waiting > 0) {
    return {
      title: `${isAre(waiting, "drive", "drives")} waiting for approval.`,
      text: "Once the placement officer approves, you can apply if your branch and CGPA fit. In this demo you play the officer too.",
      link: AS_OFFICER,
    };
  }
  if (ineligible.count > 0) {
    const drives = ineligible.count === 1 ? "1 open drive needs" : `${ineligible.count} open drives need`;
    const title = `${drives} ${formatNeeds(ineligible)}.`;
    if (locked) {
      // No link to the recruiter's login: the recruiter can't see that the drive doesn't fit, and would send them back.
      return {
        title,
        text: "Your branch and CGPA are fixed since you first applied. Switch role to the recruiter and post a job that fits them.",
      };
    }
    return {
      title,
      text: "In this demo you can still change your profile, or switch role to the recruiter and post a job that fits it.",
      link: { href: ROLE_SETTINGS.STUDENT, label: "Change your profile" },
    };
  }
  return {
    title: "No drive is open to you right now.",
    text: "A recruiter has to request one for your branch and CGPA. In this demo you play the recruiter too.",
    link: AS_RECRUITER,
  };
}
