import type { Metadata } from "next";
import { Suspense } from "react";
import { DisplayNameForm } from "@/components/display-name-form";
import { StatTiles } from "@/components/figures";
import { NextStepPanel } from "@/components/next-step-panel";
import { Loading, PageHeader, Panel, Place } from "@/components/page-parts";
import { StudentProfileForm } from "@/components/student-profile-form";
import { totalsByStatus } from "@/lib/application-state";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listStudentApplications } from "@/lib/demo/student-applications";
import { getStudentProfile, listStudentDrives } from "@/lib/demo/students";
import { studentNextStep, underWay } from "@/lib/next-step";

export const metadata: Metadata = { title: "Student overview" };

export default function StudentPage() {
  return (
    <>
      <PageHeader title="Student overview" />
      <Suspense fallback={<Loading />}>
        <StudentHome />
      </Suspense>
    </>
  );
}

async function StudentHome() {
  const actor = await requireActor("STUDENT");
  const db = getPrisma();
  // Limited to the visitor's own world, like every query (D16).
  const college = actor.collegeId
    ? await db.college.findFirst({
        where: { id: actor.collegeId, kind: "DEMO", ownerAuthUserId: actor.authUserId },
        select: { name: true, city: true },
      })
    : null;
  const [profile, drives, applications] = await Promise.all([
    getStudentProfile(db, actor),
    listStudentDrives(db, actor, {}),
    listStudentApplications(db, actor),
  ]);
  const counts = totalsByStatus(applications.map((a) => ({ status: a.status, count: 1 })));

  return (
    <>
      {college && (
        <Place icon="building" name={`${college.name}, ${college.city}`} note="demo college" testId="college-name" />
      )}
      <NextStepPanel
        step={studentNextStep({
          profileComplete: drives.profileComplete,
          locked: profile.locked,
          placed: drives.placed,
          eligible: drives.eligible.length,
          ineligible: drives.ineligible,
          waiting: drives.waiting,
          applications: counts,
        })}
      />
      <StatTiles
        tiles={[
          {
            label: "Drives open to you",
            value: drives.eligible.length,
            hint: drives.profileComplete ? undefined : "Fill in your profile first",
          },
          { label: "Applications sent", value: applications.length },
          { label: "Under way", value: underWay(counts) },
          { label: "Offers to answer", value: counts.OFFERED ?? 0 },
        ]}
      />
      <Panel title="Your profile" intro="Your branch and CGPA decide which drives you can apply to.">
        <StudentProfileForm detail={profile.detail} locked={profile.locked} />
      </Panel>
      <DisplayNameForm fullName={actor.fullName} />
    </>
  );
}
