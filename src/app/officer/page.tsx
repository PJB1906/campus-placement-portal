import type { Metadata } from "next";
import { Suspense } from "react";
import { saveCollege } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { ByStatus } from "@/components/by-status";
import { DisplayNameForm } from "@/components/display-name-form";
import { TextField } from "@/components/fields";
import { StatTiles } from "@/components/figures";
import { Greeting } from "@/components/greeting";
import { AreaHeader, Columns, Loading, Panel } from "@/components/page-parts";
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
      <Suspense fallback={<Loading />}>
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
    listCollegeApplications(db, actor, {}, RECENT),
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
            value: students === 0 ? "–" : `${report!.rate}%`,
            hint:
              students === 0
                ? "No students yet"
                : `${report!.placed} of ${students === 1 ? "1 student" : `${students} students`} placed`,
          },
        ]}
      />
      {totalOf(applications) > 0 && (
        <Columns>
          <RecentApplications rows={recent.rows} allHref="/officer/applications" />
          <ByStatus title="Applications by status" counts={applications} listHref="/officer/applications" />
        </Columns>
      )}
      <Columns>
        {college && (
          <Panel title="Your college" icon="building" intro="Students and recruiters in your demo see this name.">
            <ActionForm
              action={saveCollege}
              submitLabel="Save college"
              tone="secondary"
              fieldLabels={{ name: "College name", city: "City" }}
            >
              <TextField name="name" label="College name" defaultValue={college.name} maxLength={100} />
              <TextField name="city" label="City" defaultValue={college.city} maxLength={60} />
            </ActionForm>
          </Panel>
        )}
        <DisplayNameForm fullName={actor.fullName} />
      </Columns>
    </>
  );
}
