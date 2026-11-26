import { Suspense } from "react";
import { saveCompany } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { DisplayNameForm } from "@/components/display-name-form";
import { AreaHeader } from "@/components/area-header";
import { TextField } from "@/components/fields";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";

export default function RecruiterPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12 sm:px-8">
      <h1 className="text-2xl font-semibold sm:text-3xl">Recruiter</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
        <RecruiterHome />
      </Suspense>
    </main>
  );
}

async function RecruiterHome() {
  const actor = await requireActor("RECRUITER");
  // Limited to the visitor's own world, like every query (D16).
  const company = actor.companyId
    ? await getPrisma().company.findFirst({
        where: { id: actor.companyId, ownerAuthUserId: actor.authUserId },
        select: { name: true, industry: true },
      })
    : null;

  return (
    <>
      <AreaHeader actor={actor} />
      {company && (
        <section aria-labelledby="company-heading" className="flex flex-col gap-3">
          <h2 id="company-heading" className="text-lg font-semibold">
            Your company
          </h2>
          <p data-testid="company-name">
            {company.name}
            {company.industry && `, ${company.industry}`}
            <span className="text-zinc-600 dark:text-zinc-400"> (demo company you created)</span>
          </p>
          <ActionForm
            action={saveCompany}
            submitLabel="Save company"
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
        </section>
      )}
      <DisplayNameForm fullName={actor.fullName} />
    </>
  );
}
