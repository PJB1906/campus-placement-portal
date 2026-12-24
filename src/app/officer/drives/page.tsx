import type { Metadata } from "next";
import { Suspense } from "react";
import { OfficerDriveCard } from "@/components/officer-drive-card";
import type { IconName } from "@/components/icons";
import { Loading } from "@/components/loading";
import { AreaHeader, Empty, TitleBar } from "@/components/page-parts";
import type { DriveStatus } from "@/generated/prisma/enums";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { listCollegeDrives, type CollegeDriveView } from "@/lib/demo/officer-drives";

export const metadata: Metadata = { title: "Drive requests" };

export default function OfficerDrivesPage() {
  return (
    <>
      <AreaHeader title="Drive requests">
        Recruiters ask to hold a drive at your college. Its students see the ones you approve.
      </AreaHeader>
      <Suspense fallback={<Loading shape="cards" />}>
        <Drives />
      </Suspense>
    </>
  );
}

const GROUPS: { heading: string; icon: IconName; statuses: DriveStatus[] }[] = [
  { heading: "Waiting for approval", icon: "clock", statuses: ["REQUESTED"] },
  { heading: "Approved", icon: "check", statuses: ["APPROVED"] },
  { heading: "Closed or rejected", icon: "lock", statuses: ["CLOSED", "REJECTED"] },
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
            icon={group.icon}
            drives={drives.filter((d) => group.statuses.includes(d.status))}
          />
        ))
      )}
    </section>
  );
}

function DriveGroup({ heading, icon, drives }: { heading: string; icon: IconName; drives: CollegeDriveView[] }) {
  if (drives.length === 0) return null;
  return (
    <div className="flex flex-col gap-4">
      <TitleBar title={heading} icon={icon} className="rounded-lg" />
      <ul className="in-turn flex flex-col gap-4">
        {drives.map((d) => (
          <OfficerDriveCard key={d.id} drive={d} />
        ))}
      </ul>
    </div>
  );
}
