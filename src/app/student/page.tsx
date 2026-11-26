import { Suspense } from "react";
import { DisplayNameForm } from "@/components/display-name-form";
import { AreaHeader } from "@/components/area-header";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";

export default function StudentPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12 sm:px-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Student</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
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
      <DisplayNameForm fullName={actor.fullName} />
    </>
  );
}
