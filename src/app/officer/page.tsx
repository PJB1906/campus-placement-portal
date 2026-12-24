import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { saveCollege } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { TEXT_LINK } from "@/components/button-style";
import { DisplayNameForm } from "@/components/display-name-form";
import { TextField } from "@/components/fields";
import { BarList, StatTiles } from "@/components/figures";
import { NextStepPanel } from "@/components/next-step-panel";
import { CARD, Loading, PageHeader, Panel, Place, Section } from "@/components/page-parts";
import type { ApplicationStatus } from "@/generated/prisma/enums";
import { totalOf, type StatusCounts } from "@/lib/application-state";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { countCollegeApplications } from "@/lib/demo/officer-applications";
import { countCollegeDrives } from "@/lib/demo/officer-drives";
import { APPLICATION_STATUS_LABEL } from "@/lib/format";
import { officerNextStep } from "@/lib/next-step";
import { collegeReport } from "@/lib/reports";

export const metadata: Metadata = { title: "Placement officer overview" };

export default function OfficerPage() {
  return (
    <>
      <PageHeader title="Placement officer overview" />
      <Suspense fallback={<Loading />}>
        <OfficerHome />
      </Suspense>
    </>
  );
}

async function OfficerHome() {
  const actor = await requireActor("OFFICER");
  const db = getPrisma();
  const [college, drives, applications, report] = await Promise.all([
    // Limited to the visitor's own world, like every query (D16).
    actor.collegeId
      ? db.college.findFirst({
          where: { id: actor.collegeId, kind: "DEMO", ownerAuthUserId: actor.authUserId },
          select: { name: true, city: true },
        })
      : null,
    countCollegeDrives(db, actor),
    countCollegeApplications(db, actor),
    collegeReport(db, actor),
  ]);
  const students = report?.students ?? 0;

  return (
    <>
      {college && (
        <Place
          icon="building"
          name={`${college.name}, ${college.city}`}
          note="demo college you created"
          testId="college-name"
        />
      )}
      <NextStepPanel step={officerNextStep({ drives, applications })} />
      <StatTiles
        tiles={[
          { label: "Requests to answer", value: drives.REQUESTED },
          { label: "Open drives", value: drives.APPROVED },
          { label: "Applications", value: totalOf(applications) },
          {
            label: "Placement rate",
            value: students === 0 ? "–" : `${report!.rate}%`,
            hint:
              students === 0
                ? "No students yet"
                : `${report!.placed} of ${students === 1 ? "1 student" : `${students} students`} placed`,
          },
        ]}
      />
      {totalOf(applications) > 0 && <ByStatus applications={applications} />}
      {college && (
        <Panel title="Your college" intro="Students and recruiters in your demo see this name.">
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
    </>
  );
}

/** The way to an accepted offer is always shown whole; the ways an application can end early, only once one has. */
const STAGES: ApplicationStatus[] = ["APPLIED", "SHORTLISTED", "INTERVIEWED", "OFFERED", "ACCEPTED"];
const ENDED: ApplicationStatus[] = ["DECLINED", "REJECTED", "WITHDRAWN"];

function ByStatus({ applications }: { applications: StatusCounts }) {
  const statuses = [...STAGES, ...ENDED.filter((s) => applications[s])];
  return (
    <Section title="Applications by status">
      <div className={`${CARD} p-4 sm:p-6`}>
        <BarList
          full={totalOf(applications)}
          rows={statuses.map((s) => ({
            key: s,
            label: (
              <Link href={`/officer/applications?status=${s}`} className={TEXT_LINK}>
                {APPLICATION_STATUS_LABEL[s]}
              </Link>
            ),
            amount: applications[s] ?? 0,
            value: String(applications[s] ?? 0),
          }))}
        />
      </div>
    </Section>
  );
}
