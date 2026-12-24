import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { saveCollege } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { DisplayNameForm } from "@/components/display-name-form";
import { AreaHeader } from "@/components/area-header";
import { TextField } from "@/components/fields";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { countWaitingDrives } from "@/lib/demo/officer-drives";

export const metadata: Metadata = { title: "Your college" };

export default function OfficerPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12">
      <h1 className="text-2xl font-semibold sm:text-3xl">Placement officer</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <OfficerHome />
      </Suspense>
    </main>
  );
}

async function OfficerHome() {
  const actor = await requireActor("OFFICER");
  // Limited to the visitor's own world, like every query (D16).
  const college = actor.collegeId
    ? await getPrisma().college.findFirst({
        where: { id: actor.collegeId, kind: "DEMO", ownerAuthUserId: actor.authUserId },
        select: { name: true, city: true },
      })
    : null;
  const waiting = await countWaitingDrives(getPrisma(), actor);

  return (
    <>
      <AreaHeader actor={actor} />
      <Link
        href="/officer/drives"
        className="self-start rounded bg-zinc-900 px-4 py-2 text-white hover:bg-zinc-700 dark:hover:bg-zinc-300 dark:bg-zinc-100 dark:text-zinc-900"
      >
        Drive requests
      </Link>
      {waiting > 0 && (
        <p data-testid="waiting-drives">
          {waiting === 1 ? "1 request is" : `${waiting} requests are`} waiting for your answer.
        </p>
      )}
      <Link href="/officer/applications" className="self-start underline">
        Applications
      </Link>
      <Link href="/officer/reports" className="self-start underline">
        Reports
      </Link>
      <Link href="/officer/reconciliation" className="self-start underline">
        Reconciliation
      </Link>
      <Link href="/officer/usage" className="self-start underline">
        Usage
      </Link>
      {college && (
        <section aria-labelledby="college-heading" className="flex flex-col gap-3">
          <h2 id="college-heading" className="text-lg font-semibold">
            Your college
          </h2>
          <p data-testid="college-name">
            {college.name}, {college.city}
            <span className="text-zinc-600 dark:text-zinc-400"> (demo college you created)</span>
          </p>
          <ActionForm
            action={saveCollege}
            submitLabel="Save college"
            fieldLabels={{ name: "College name", city: "City" }}
          >
            <TextField name="name" label="College name" defaultValue={college.name} maxLength={100} />
            <TextField name="city" label="City" defaultValue={college.city} maxLength={60} />
          </ActionForm>
        </section>
      )}
      <DisplayNameForm fullName={actor.fullName} />
    </>
  );
}
