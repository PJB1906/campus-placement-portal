import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AreaHeader } from "@/components/area-header";
import { OfficerDriveCard } from "@/components/officer-drive-card";
import type { DriveStatus } from "@/generated/prisma/enums";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listCollegeDrives, type CollegeDriveView } from "@/lib/demo/officer-drives";

export const metadata: Metadata = { title: "Drive requests" };

export default function OfficerDrivesPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Drives</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Loading…</p>}>
        <Drives />
      </Suspense>
    </main>
  );
}

const GROUPS: { heading: string; statuses: DriveStatus[] }[] = [
  { heading: "Waiting for approval", statuses: ["REQUESTED"] },
  { heading: "Approved", statuses: ["APPROVED"] },
  { heading: "Closed or rejected", statuses: ["CLOSED", "REJECTED"] },
];

async function Drives() {
  const actor = await requireActor("OFFICER");
  const drives = await listCollegeDrives(getPrisma(), actor);

  return (
    <>
      <AreaHeader actor={actor} />
      <Link href="/officer" className="self-start underline">
        Back to your college
      </Link>
      <section aria-labelledby="drives-heading" className="flex flex-col gap-4">
        <h2 id="drives-heading" className="text-lg font-semibold">
          Drive requests
        </h2>
        {drives.length === 0 ? (
          <p>No drives have been requested at your college yet.</p>
        ) : (
          GROUPS.map((group) => (
            <DriveGroup
              key={group.heading}
              heading={group.heading}
              drives={drives.filter((d) => group.statuses.includes(d.status))}
            />
          ))
        )}
      </section>
    </>
  );
}

function DriveGroup({ heading, drives }: { heading: string; drives: CollegeDriveView[] }) {
  if (drives.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">{heading}</h3>
      <ul className="flex flex-col gap-3">
        {drives.map((d) => (
          <OfficerDriveCard key={d.id} drive={d} />
        ))}
      </ul>
    </div>
  );
}
