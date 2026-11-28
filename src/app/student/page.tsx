import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DisplayNameForm } from "@/components/display-name-form";
import { AreaHeader } from "@/components/area-header";
import { StudentProfileForm } from "@/components/student-profile-form";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { getStudentProfile } from "@/lib/demo/students";

export const metadata: Metadata = { title: "Student profile" };

export default function StudentPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Student</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <StudentHome />
      </Suspense>
    </main>
  );
}

async function StudentHome() {
  const actor = await requireActor("STUDENT");
  // Limited to the visitor's own world, like every query (D16).
  const college = actor.collegeId
    ? await getPrisma().college.findFirst({
        where: { id: actor.collegeId, kind: "DEMO", ownerAuthUserId: actor.authUserId },
        select: { name: true, city: true },
      })
    : null;
  const profile = await getStudentProfile(getPrisma(), actor);

  return (
    <>
      <AreaHeader actor={actor} />
      {college && (
        <section aria-labelledby="college-heading" className="flex flex-col gap-2">
          <h2 id="college-heading" className="text-lg font-semibold">
            Your college
          </h2>
          <p data-testid="college-name">
            {college.name}, {college.city}
            <span className="text-zinc-600 dark:text-zinc-400"> (demo college)</span>
          </p>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Link
          href="/student/drives"
          className="rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:hover:bg-zinc-300 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Find drives
        </Link>
        <Link href="/student/applications" className="underline">
          Your applications
        </Link>
      </div>
      <section aria-labelledby="profile-heading" className="flex flex-col gap-3">
        <h2 id="profile-heading" className="text-lg font-semibold">
          Your profile
        </h2>
        {!profile.detail && (
          <p className="text-zinc-700 dark:text-zinc-300">Complete your profile to see the drives you can apply to.</p>
        )}
        <StudentProfileForm detail={profile.detail} locked={profile.locked} />
      </section>
      <DisplayNameForm fullName={actor.fullName} />
    </>
  );
}
