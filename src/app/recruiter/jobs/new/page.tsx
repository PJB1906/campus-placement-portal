import type { Metadata } from "next";
import { Suspense } from "react";
import { createJobAction } from "@/app/actions/jobs";
import { JobForm } from "@/components/job-form";
import { Loading } from "@/components/loading";
import { AreaHeader, CARD } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";

export const metadata: Metadata = { title: "Post a job" };

export default function NewJobPage() {
  return (
    <>
      <AreaHeader title="Post a job">
        Next, you can request a drive for it at a college. Its students can apply once the college approves.
      </AreaHeader>
      <Suspense fallback={<Loading shape="form" />}>
        <NewJob />
      </Suspense>
    </>
  );
}

async function NewJob() {
  await requireActor("RECRUITER");
  return (
    <div className={`${CARD} p-4 sm:p-6`}>
      <JobForm action={createJobAction} submitLabel="Post job" />
    </div>
  );
}
