import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createJobAction } from "@/app/actions/jobs";
import { AreaHeader } from "@/components/area-header";
import { JobForm } from "@/components/job-form";
import { requireActor } from "@/lib/auth/actor";

export const metadata: Metadata = { title: "Post a job" };

export default function NewJobPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Post a job</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <NewJob />
      </Suspense>
    </main>
  );
}

async function NewJob() {
  const actor = await requireActor("RECRUITER");
  return (
    <>
      <AreaHeader actor={actor} />
      <Link href="/recruiter" className="self-start underline">
        Back to your jobs
      </Link>
      <JobForm action={createJobAction} submitLabel="Post job" />
    </>
  );
}
