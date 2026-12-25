/** The top of each role's overview: who is logged in, for which college or company, and what they can do next. */
import Link from "next/link";
import { BUTTON } from "@/components/button-style";
import { Icon, type IconName } from "@/components/icons";
import { Banner } from "@/components/page-parts";
import type { NextStep } from "@/lib/next-step";

export function Greeting({
  name,
  place,
  step,
}: {
  name: string;
  /** The college or company the visitor acts for. */
  place: { icon: IconName; name: string; note: string; testId: string } | null;
  step: NextStep;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <Banner>
        <p className="text-lg font-medium">Hello,</p>
        <p className="text-2xl font-bold tracking-tight text-primary-strong sm:text-3xl">{name}</p>
        {place && (
          <p data-testid={place.testId} className="mt-2 flex items-start gap-2">
            <Icon name={place.icon} className="mt-0.5 size-5 text-primary-strong" />
            <span className="min-w-0">
              {place.name} ({place.note})
            </span>
          </p>
        )}
      </Banner>
      <NextStepPart step={step} />
    </div>
  );
}

/** What the visitor can do next (src/lib/next-step.ts). */
function NextStepPart({ step }: { step: NextStep }) {
  return (
    <section
      aria-label="Next step"
      className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-l-4 border-primary py-4 pr-4 pl-3 sm:pr-8 sm:pl-7"
    >
      <div className="flex max-w-prose flex-col gap-0.5">
        <p className="text-sm font-semibold text-primary">Next step</p>
        <h2 className="text-lg" data-testid="next-step">
          {step.title}
        </h2>
        <p className="text-sm text-muted">{step.text}</p>
      </div>
      {step.link && (
        <Link href={step.link.href} className={`group ${BUTTON.primary}`}>
          {step.link.label}
          <Icon name="arrow" className="size-5 transition-transform duration-200 group-hover:translate-x-1" />
        </Link>
      )}
    </section>
  );
}
