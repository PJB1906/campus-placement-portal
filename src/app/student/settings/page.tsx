import type { Metadata } from "next";
import { Suspense } from "react";
import { DisplayNameForm } from "@/components/display-name-form";
import { Loading } from "@/components/loading";
import { AreaHeader, Columns, Panel } from "@/components/page-parts";
import { StudentProfileForm } from "@/components/student-profile-form";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { getStudentProfile } from "@/lib/demo/students";

export const metadata: Metadata = { title: "Student settings" };

export default function StudentSettingsPage() {
  return (
    <>
      <AreaHeader title="Student settings" />
      <Suspense fallback={<Loading shape="parts" />}>
        <StudentSettings />
      </Suspense>
    </>
  );
}

async function StudentSettings() {
  const actor = await requireActor("STUDENT");
  const { detail, locked } = await getStudentProfile(getPrisma(), actor);
  return (
    <Columns>
      <Panel title="Your profile" icon="cap" intro="Your branch and CGPA decide which drives you can apply to.">
        <StudentProfileForm detail={detail} locked={locked} />
      </Panel>
      <DisplayNameForm role={actor.role} fullName={actor.fullName} />
    </Columns>
  );
}
