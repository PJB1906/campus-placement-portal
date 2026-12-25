import type { Metadata } from "next";
import { Suspense } from "react";
import { saveCompany } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { DisplayNameForm } from "@/components/display-name-form";
import { TextField } from "@/components/fields";
import { Loading } from "@/components/loading";
import { AreaHeader, Columns, Panel } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";

export const metadata: Metadata = { title: "Recruiter settings" };

export default function RecruiterSettingsPage() {
  return (
    <>
      <AreaHeader title="Recruiter settings" />
      <Suspense fallback={<Loading shape="parts" />}>
        <RecruiterSettings />
      </Suspense>
    </>
  );
}

async function RecruiterSettings() {
  const actor = await requireActor("RECRUITER");
  // Limited to the visitor's own world, like every query (D16).
  const company = actor.companyId
    ? await getPrisma().company.findFirst({
        where: { id: actor.companyId, ownerAuthUserId: actor.authUserId },
        select: { name: true, industry: true },
      })
    : null;
  return (
    <Columns>
      {company && (
        <Panel title="Your company" icon="building" intro="Students see the name with every job you post.">
          <ActionForm
            action={saveCompany}
            submitLabel="Save company"
            tone="secondary"
            fieldLabels={{ name: "Company name", industry: "Industry" }}
          >
            <TextField name="name" label="Company name" defaultValue={company.name} maxLength={100} />
            <TextField
              name="industry"
              label="Industry"
              defaultValue={company.industry ?? ""}
              maxLength={60}
              required={false}
            />
          </ActionForm>
        </Panel>
      )}
      <DisplayNameForm role={actor.role} fullName={actor.fullName} />
    </Columns>
  );
}
