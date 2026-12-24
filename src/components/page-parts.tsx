/** The parts every page is built from: its title, its sections, and what they show while loading or empty. */
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";

export const CARD = "rounded-xl border border-border bg-card";

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl sm:text-3xl">{title}</h1>
      {children && <p className="max-w-prose text-muted">{children}</p>}
    </div>
  );
}

/**
 * A titled part of a page. It is named by `aria-label` and not by its heading's id: Next keeps recent pages in the
 * document, hidden, and two pages with the same id would name each other's sections.
 */
export function Section({
  title,
  intro,
  action,
  children,
}: {
  title: string;
  intro?: ReactNode;
  /** A link or button beside the title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="text-xl">{title}</h2>
        {action}
      </div>
      {intro && <p className="max-w-prose text-muted">{intro}</p>}
      {children}
    </section>
  );
}

/** A section on a card of its own, for a form or some settings. On a wide screen the title stands beside the content. */
export function Panel({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className={`${CARD} grid gap-4 p-4 sm:p-6 md:grid-cols-3 md:gap-8`}>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl">{title}</h2>
        {intro && <p className="text-sm text-muted">{intro}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-4 md:col-span-2">{children}</div>
    </section>
  );
}

/** What a list shows while it has nothing in it. */
export function Empty({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className={`${CARD} flex items-center gap-4 border-dashed p-4 text-muted sm:p-6`}>
      <Icon name={icon} className="size-6" />
      <p>{children}</p>
    </div>
  );
}

const NOTICE = {
  info: { look: "bg-primary-soft text-primary-strong", icon: "alert" },
  success: { look: "bg-success-soft text-success", icon: "check" },
  danger: { look: "bg-danger-soft text-danger", icon: "alert" },
} as const;

/** A message that stands out from the page. Its icon says the same as its colour. */
export function Notice({ tone, role, children }: { tone: keyof typeof NOTICE; role?: "alert"; children: ReactNode }) {
  const { look, icon } = NOTICE[tone];
  return (
    <div role={role} className={`flex gap-3 rounded-lg px-4 py-3 ${look}`}>
      <Icon name={icon} className="mt-0.5 size-5" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** The college or company the visitor acts for, first on each overview. */
export function Place({ icon, name, note, testId }: { icon: IconName; name: string; note: string; testId: string }) {
  return (
    <p data-testid={testId} className="flex items-start gap-2 font-medium">
      <Icon name={icon} className="mt-0.5 size-5 text-primary-strong" />
      <span className="min-w-0">
        {name}
        <span className="font-normal text-muted"> ({note})</span>
      </span>
    </p>
  );
}

export type Fact = { icon: IconName; name: string; value: string };

/** Facts about a job or an application: an icon for the eye, and the fact's name for screen readers. */
export function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
      {facts.map((f) => (
        <div key={f.name} className="max-w-full">
          <dt className="sr-only">{f.name}:</dt>{" "}
          <dd className="flex items-start gap-1.5">
            <Icon name={f.icon} className="mt-0.5 size-4" />
            <span className="min-w-0">{f.value}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The top of a card about one record: its name, what is known about it, and its status at the far end. */
export function CardTop({
  title,
  level = 3,
  status,
  announce = true,
  children,
}: {
  title: ReactNode;
  level?: 2 | 3;
  status: ReactNode;
  /** Whether a screen reader reads the status out when it changes: after a move, the form that made it is gone. */
  announce?: boolean;
  children: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
      <div className="flex min-w-0 flex-col gap-2">
        <Heading className="text-lg">{title}</Heading>
        {children}
      </div>
      <p aria-live={announce ? "polite" : undefined} className="shrink-0">
        <span className="sr-only">Status: </span>
        {status}
      </p>
    </div>
  );
}

/** Part of a form that can't be changed any more, and why. */
export function Fixed({ reason, children }: { reason: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-subtle px-4 py-3">
      <p className="flex items-start gap-2 text-sm text-muted">
        <Icon name="lock" className="mt-0.5 size-4" />
        {reason}
      </p>
      {children}
    </div>
  );
}

/** Grey shapes in place of the content, so the page keeps its height until the content arrives. */
export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="sr-only">{label}</p>
      <div aria-hidden="true" className="h-28 animate-pulse rounded-xl bg-subtle" />
      <div aria-hidden="true" className="h-64 animate-pulse rounded-xl bg-subtle" />
    </div>
  );
}
