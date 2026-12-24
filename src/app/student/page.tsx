import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TEXT_LINK } from "@/components/button-style";
import { DisplayNameForm } from "@/components/display-name-form";
import { StatTiles } from "@/components/figures";
import { Greeting } from "@/components/greeting";
import { AreaHeader, Columns, Loading, Panel } from "@/components/page-parts";
import { RECENT, RecentApplications } from "@/components/recent-applications";
import { StudentProfileForm } from "@/components/student-profile-form";
import { totalsByStatus } from "@/lib/application-state";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listStudentApplications } from "@/lib/demo/student-applications";
import { getStudentProfile, listStudentDrives, type StudentDriveView } from "@/lib/demo/students";
import { formatPackageRange } from "@/lib/format";
import { studentNextStep, underWay } from "@/lib/next-step";

export const metadata: Metadata = { title: "Student overview" };

export default function StudentPage() {
  return (
    <>
      <AreaHeader title="Student overview" />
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
      <Greeting
        name={actor.fullName}
        place={
          college && {
            icon: "building",
            name: `${college.name}, ${college.city}`,
            note: "demo college",
            testId: "college-name",
          }
        }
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
            icon: "calendar",
            label: "Drives open to you",
            value: drives.eligible.length,
            hint: drives.profileComplete ? undefined : "Fill in your profile first",
          },
          { icon: "send", label: "Applications sent", value: applications.length },
          { icon: "clock", label: "Under way", value: underWay(counts) },
          { icon: "letter", label: "Offers to answer", value: counts.OFFERED ?? 0 },
        ]}
      />
      {(applications.length > 0 || drives.eligible.length > 0) && (
        <Columns>
          {applications.length > 0 && <RecentApplications rows={applications} allHref="/student/applications" />}
          {drives.eligible.length > 0 && <OpenDrives drives={drives.eligible} />}
        </Columns>
      )}
      <Columns>
        <Panel title="Your profile" icon="cap" intro="Your branch and CGPA decide which drives you can apply to.">
          <StudentProfileForm detail={profile.detail} locked={profile.locked} />
        </Panel>
        <DisplayNameForm fullName={actor.fullName} />
      </Columns>
    </>
  );
}

/** The newest drives the student can apply to; applying is on the page of all of them. */
function OpenDrives({ drives }: { drives: StudentDriveView[] }) {
  return (
    <Panel
      title="Drives open to you"
      icon="calendar"
      warm
      edgeToEdge
      action={
        <Link href="/student/drives" className={`text-sm font-medium ${TEXT_LINK}`}>
          View all<span className="sr-only"> drives</span>
        </Link>
      }
    >
      <ul className="divide-y divide-border">
        {drives.slice(0, RECENT).map((d) => (
          <li key={d.driveId} className="px-4 py-3 sm:px-6">
            <p className="font-semibold">{d.title}</p>
            <p className="text-sm text-muted">
              {d.companyName}, {formatPackageRange(d.minPackage, d.maxPackage)}
            </p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
