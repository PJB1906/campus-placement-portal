import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { TEXT_LINK } from "@/components/button-style";
import { Loading } from "@/components/loading";
import { AreaHeader, Empty } from "@/components/page-parts";
import { StudentApplicationCard } from "@/components/student-application-card";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listStudentApplications } from "@/lib/demo/student-applications";

export const metadata: Metadata = { title: "Your applications" };

export default function StudentApplicationsPage() {
  return (
    <>
      <AreaHeader title="Your applications" />
      <Suspense fallback={<Loading shape="cards" />}>
        <Applications />
      </Suspense>
    </>
  );
}

async function Applications() {
  const actor = await requireActor("STUDENT");
  const applications = await listStudentApplications(getPrisma(), actor);
  return (
    <section aria-label="Your applications">
      {applications.length === 0 ? (
        <Empty icon="checklist">
          You haven&apos;t applied to any drives yet.{" "}
          <Link href="/student/drives" className={`inline ${TEXT_LINK}`}>
            Find drives
          </Link>
        </Empty>
      ) : (
        <ul className="in-turn flex flex-col gap-4">
          {applications.map((a) => (
            <StudentApplicationCard key={a.id} application={a} />
          ))}
        </ul>
      )}
    </section>
  );
}
