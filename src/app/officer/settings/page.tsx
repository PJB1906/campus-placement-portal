import type { Metadata } from "next";
import { Suspense } from "react";
import { saveCollege } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { DisplayNameForm } from "@/components/display-name-form";
import { TextField } from "@/components/fields";
import { Loading } from "@/components/loading";
import { AreaHeader, Columns, Panel } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";

export const metadata: Metadata = { title: "Placement officer settings" };

export default function OfficerSettingsPage() {
  return (
    <>
      <AreaHeader title="Placement officer settings" />
      <Suspense fallback={<Loading shape="parts" />}>
        <OfficerSettings />
      </Suspense>
    </>
  );
}

async function OfficerSettings() {
  const actor = await requireActor("OFFICER");
  // Limited to the visitor's own world, like every query (D16).
  const college = actor.collegeId
    ? await getPrisma().college.findFirst({
        where: { id: actor.collegeId, kind: "DEMO", ownerAuthUserId: actor.authUserId },
        select: { name: true, city: true },
      })
    : null;
  return (
    <Columns>
      {college && (
        <Panel title="Your college" icon="building" intro="Students and recruiters in your demo see this name.">
          <ActionForm
            action={saveCollege}
            submitLabel="Save college"
            tone="secondary"
            fieldLabels={{ name: "College name", city: "City" }}
          >
            <TextField name="name" label="College name" defaultValue={college.name} maxLength={100} />
            <TextField name="city" label="City" defaultValue={college.city} maxLength={60} />
          </ActionForm>
        </Panel>
      )}
      <DisplayNameForm role={actor.role} fullName={actor.fullName} />
    </Columns>
  );
}
