import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AreaHeader } from "@/components/area-header";
import { requireActor } from "@/lib/auth/actor";
import { getPrisma } from "@/lib/db";
import { worldReconciliation } from "@/lib/reconciliation";
import { CHECK_RECORD, CHECK_TITLES } from "@/lib/reconciliation-sql";

export const metadata: Metadata = { title: "Reconciliation" };

export default function OfficerReconciliationPage() {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="focus:outline-none mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-8 sm:py-12"
    >
      <h1 className="text-2xl font-semibold sm:text-3xl">Reconciliation</h1>
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400">Checking…</p>}>
        <Reconciliation />
      </Suspense>
    </main>
  );
}

const CHECKS = Object.entries(CHECK_TITLES);

async function Reconciliation() {
  const actor = await requireActor("OFFICER");
  // Never null here: requireActor has already made sure this is an officer.
  const problems = (await worldReconciliation(getPrisma(), actor)) ?? [];

  return (
    <>
      <AreaHeader actor={actor} />
      <Link href="/officer" className="self-start underline">
        Back to your college
      </Link>
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        These checks compare your college&apos;s records with each other each time you open this page. Problems show
        record ids only.
      </p>

      <section aria-labelledby="result-heading" className="flex flex-col gap-3">
        <h2 id="result-heading" className="text-lg font-semibold">
          Result
        </h2>
        {problems.length === 0 ? (
          <p data-testid="reconciliation-result">
            All {CHECKS.length} checks passed: your records agree with each other.
          </p>
        ) : (
          <>
            <p data-testid="reconciliation-result">
              {problems.length === 1 ? "1 problem found." : `${problems.length} problems found.`}
            </p>
            <ul className="flex flex-col gap-3">
              {problems.map((p) => (
                <li
                  key={`${p.check_name}-${p.entity_id}`}
                  className="flex flex-col gap-1 rounded border border-red-300 p-3 dark:border-red-800"
                >
                  <span className="font-medium">{CHECK_TITLES[p.check_name] ?? p.check_name}: failed</span>
                  <span className="text-sm">{p.detail}</span>
                  <span className="text-sm text-zinc-600 dark:text-zinc-400">
                    {CHECK_RECORD[p.check_name] ?? "Record"} {p.entity_id}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="checks-heading" className="flex flex-col gap-3">
        <h2 id="checks-heading" className="text-lg font-semibold">
          What is checked
        </h2>
        <ul className="list-disc pl-5">
          {CHECKS.map(([name, title]) => (
            <li key={name}>{title}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
