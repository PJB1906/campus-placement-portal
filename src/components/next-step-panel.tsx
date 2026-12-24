/** What the visitor can do next (src/lib/next-step.ts), at the top of each role's overview. */
import Link from "next/link";
import { BUTTON } from "@/components/button-style";
import { Icon } from "@/components/icons";
import type { NextStep } from "@/lib/next-step";

export function NextStepPanel({ step }: { step: NextStep }) {
  return (
    <section
      aria-label="Next step"
      className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl border-l-4 border-primary bg-primary-soft p-4 sm:p-6"
    >
      <div className="flex max-w-prose flex-col gap-1">
        <p className="text-sm font-semibold text-primary-strong">Next step</p>
        <h2 className="text-xl" data-testid="next-step">
          {step.title}
        </h2>
        <p>{step.text}</p>
      </div>
      {step.link && (
        <Link href={step.link.href} className={BUTTON.primary}>
          {step.link.label}
          <Icon name="arrow" />
        </Link>
      )}
    </section>
  );
}
