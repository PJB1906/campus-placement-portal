import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AreaHeader } from "@/components/area-header";
import { StudentApplicationCard } from "@/components/student-application-card";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listStudentApplications } from "@/lib/demo/student-applications";

export const metadata: Metadata = { title: "Your applications" };

export default function StudentApplicationsPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Applications</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Applications />
      </Suspense>
    </main>
  );
}

async function Applications() {
  const actor = await requireActor("STUDENT");
  const applications = await listStudentApplications(getPrisma(), actor);

  return (
    <>
      <AreaHeader actor={actor} />
      <div className="flex flex-wrap gap-4">
        <Link href="/student" className="underline">
          Back to your profile
        </Link>
        {applications.length > 0 && (
          <Link href="/student/drives" className="underline">
            Find drives
          </Link>
        )}
      </div>

      <section aria-labelledby="applications-heading" className="flex flex-col gap-3">
        <h2 id="applications-heading" className="text-lg font-semibold">
          Your applications
        </h2>
        {applications.length === 0 ? (
          <p>
            You haven&apos;t applied to any drives yet.{" "}
            <Link href="/student/drives" className="underline">
              Find drives
            </Link>
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {applications.map((a) => (
              <StudentApplicationCard key={a.id} application={a} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
