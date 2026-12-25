import type { Metadata } from "next";
import { Suspense } from "react";
import { ByStatus } from "@/components/by-status";
import { StatTiles } from "@/components/figures";
import { Greeting } from "@/components/greeting";
import { Loading } from "@/components/loading";
import { AreaHeader, Columns } from "@/components/page-parts";
import { RECENT, RecentApplications } from "@/components/recent-applications";
import { totalOf } from "@/lib/application-state";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { countCollegeApplications, listCollegeApplications } from "@/lib/demo/officer-applications";
import { countCollegeDrives, countDrivesWithoutApplicants } from "@/lib/demo/officer-drives";
import { officerNextStep } from "@/lib/next-step";
import { collegeReport } from "@/lib/reports";

export const metadata: Metadata = { title: "Placement officer overview" };

export default function OfficerPage() {
  return (
    <>
      <AreaHeader title="Placement officer overview" />
      <Suspense fallback={<Loading shape="overview" />}>
        <OfficerHome />
      </Suspense>
    </>
  );
}

async function OfficerHome() {
  const actor = await requireActor("OFFICER");
  const db = getPrisma();
  const [college, drives, noApplicants, applications, recent, report] = await Promise.all([
    // Limited to the visitor's own world, like every query (D16).
    actor.collegeId
      ? db.college.findFirst({
          where: { id: actor.collegeId, kind: "DEMO", ownerAuthUserId: actor.authUserId },
          select: { name: true, city: true },
        })
      : null,
    countCollegeDrives(db, actor),
    countDrivesWithoutApplicants(db, actor),
    countCollegeApplications(db, actor),
    listCollegeApplications(db, actor, {}, { size: RECENT }),
    collegeReport(db, actor),
  ]);
  const students = report?.students ?? 0;

  return (
    <>
      <Greeting
        name={actor.fullName}
        place={
          college && {
            icon: "building",
            name: `${college.name}, ${college.city}`,
            note: "demo college you created",
            testId: "college-name",
          }
        }
        step={officerNextStep({ drives, noApplicants, applications })}
      />
      <StatTiles
        tiles={[
          { icon: "inbox", label: "Requests to answer", value: drives.REQUESTED },
          { icon: "calendar", label: "Open drives", value: drives.APPROVED },
          { icon: "checklist", label: "Applications", value: totalOf(applications) },
          {
            icon: "cap",
            label: "Placement rate",
            value: report?.rate ?? null,
            unit: "%",
            hint:
              students === 0
                ? "No students yet"
                : `${report!.placed} of ${students === 1 ? "1 student" : `${students} students`} placed`,
          },
        ]}
      />
      <Columns>
        <RecentApplications
          rows={recent.rows}
          allHref="/officer/applications"
          whenEmpty="They appear here once a student applies to a drive at your college."
        />
        {totalOf(applications) > 0 && (
          <ByStatus title="Applications by status" counts={applications} listHref="/officer/applications" />
        )}
      </Columns>
    </>
  );
}
