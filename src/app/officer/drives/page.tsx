import type { Metadata } from "next";
import { Suspense } from "react";
import { OfficerDriveCard } from "@/components/officer-drive-card";
import { Empty, Loading, PageHeader } from "@/components/page-parts";
import type { DriveStatus } from "@/generated/prisma/enums";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listCollegeDrives, type CollegeDriveView } from "@/lib/demo/officer-drives";

export const metadata: Metadata = { title: "Drive requests" };

export default function OfficerDrivesPage() {
  return (
    <>
      <PageHeader title="Drive requests">
        Recruiters ask to hold a drive at your college. Its students see the ones you approve.
      </PageHeader>
      <Suspense fallback={<Loading />}>
        <Drives />
      </Suspense>
    </>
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
    <section aria-label="Drive requests" className="flex flex-col gap-8">
      {drives.length === 0 ? (
        <Empty icon="inbox">No drives have been requested at your college yet.</Empty>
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
  );
}

function DriveGroup({ heading, drives }: { heading: string; drives: CollegeDriveView[] }) {
  if (drives.length === 0) return null;
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl">{heading}</h2>
      <ul className="flex flex-col gap-4">
        {drives.map((d) => (
          <OfficerDriveCard key={d.id} drive={d} />
        ))}
      </ul>
    </div>
  );
}
