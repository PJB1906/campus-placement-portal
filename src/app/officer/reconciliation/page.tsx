import type { Metadata } from "next";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { Loading } from "@/components/loading";
import { AreaHeader, CARD, Notice, Panel, Section } from "@/components/page-parts";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { worldReconciliation } from "@/lib/reconciliation";
import { CHECK_RECORD, CHECK_TITLES } from "@/lib/reconciliation-sql";

export const metadata: Metadata = { title: "Reconciliation" };

export default function OfficerReconciliationPage() {
  return (
    <>
      <AreaHeader title="Reconciliation">
        These checks compare your college&apos;s records with each other each time you open this page. Problems show
        record ids only.
      </AreaHeader>
      <Suspense fallback={<Loading shape="cards" label="Checking…" />}>
        <Reconciliation />
      </Suspense>
    </>
  );
}

const CHECKS = Object.entries(CHECK_TITLES);

async function Reconciliation() {
  const actor = await requireActor("OFFICER");
  // Never null here: requireActor has already made sure this is an officer.
  const problems = (await worldReconciliation(getPrisma(), actor)) ?? [];
  const failed = new Set(problems.map((p) => p.check_name));

  return (
    <>
      <Section title="Result" icon="shield">
        <Notice tone={problems.length === 0 ? "success" : "danger"}>
          <p data-testid="reconciliation-result" className="font-medium">
            {problems.length === 0
              ? `All ${CHECKS.length} checks passed: your records agree with each other.`
              : problems.length === 1
                ? "1 problem found."
                : `${problems.length} problems found.`}
          </p>
        </Notice>
        {problems.length > 0 && (
          <ul className={`${CARD} divide-y divide-border`}>
            {problems.map((p) => (
              <li key={`${p.check_name}-${p.entity_id}`} className="flex flex-col gap-1 p-4 sm:p-6">
                <span className="font-medium">{CHECK_TITLES[p.check_name] ?? p.check_name}: failed</span>
                <span>{p.detail}</span>
                <span className="text-sm text-muted">
                  {CHECK_RECORD[p.check_name] ?? "Record"} {p.entity_id}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Panel title="What is checked" icon="checklist" edgeToEdge>
        <ul className="divide-y divide-border">
          {CHECKS.map(([name, title]) => (
            <li key={name} className="flex items-start justify-between gap-4 p-4 sm:px-6">
              <span className="min-w-0">
                {title}
                <span className="sr-only">: </span>
              </span>
              {failed.has(name) ? (
                <span className="flex shrink-0 items-center gap-1.5 font-medium text-danger">
                  <Icon name="cross" />
                  Failed
                </span>
              ) : (
                <span className="flex shrink-0 items-center gap-1.5 font-medium text-success">
                  <Icon name="check" />
                  Passed
                </span>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}
