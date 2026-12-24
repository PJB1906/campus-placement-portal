/** The parts every page is built from: its title, its sections, and what they show while loading or empty. */
import type { ReactNode } from "react";
import { Books } from "@/components/books";
import { Icon, type IconName } from "@/components/icons";

export const CARD = "rounded-xl border border-border bg-card";

/** The title of a page outside the role areas. */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl tracking-tight sm:text-3xl">{title}</h1>
      {children && <p className="max-w-prose text-muted">{children}</p>}
    </div>
  );
}

/**
 * The title of a page in a role's area, and a line about the page below it. On a wide screen the title stands in a
 * bar that stays at the top. The space at its end is for the visitor's sign (AreaShell).
 */
export function AreaHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <div className="w-full! lg:sticky lg:top-0 lg:z-20 lg:border-b lg:border-border lg:bg-card">
        <h1 className="page-width text-2xl tracking-tight lg:flex lg:min-h-16 lg:items-center lg:py-3 lg:pr-80 lg:text-xl">
          {title}
        </h1>
      </div>
      {children && (
        <div className="max-lg:-mt-4">
          <p className="max-w-prose text-muted">{children}</p>
        </div>
      )}
    </>
  );
}

type Titled = {
  title: string;
  icon: IconName;
  /** A link or button at the far end of the title's bar. */
  action?: ReactNode;
};

/** The coloured bar with the title of a part of the page. `warm` is for the part at the side. */
export function TitleBar({
  title,
  icon,
  action,
  warm = false,
  className,
}: Titled & { warm?: boolean; className: string }) {
  return (
    <div
      className={`flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-1.5 sm:px-6 ${warm ? "bg-band-warm" : "bg-band"} ${className}`}
    >
      <h2 className="flex min-w-0 items-center gap-2.5 text-sm tracking-wide uppercase sm:text-base">
        <Icon name={icon} />
        <span className="min-w-0">{title}</span>
      </h2>
      {action}
    </div>
  );
}

/**
 * A titled part of a page, with its content below the bar. It is named by `aria-label` and not by its heading's id:
 * Next keeps recent pages in the document, hidden, and two pages with the same id would name each other's sections.
 */
export function Section({ title, icon, intro, action, children }: Titled & { intro?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      <TitleBar title={title} icon={icon} action={action} className="rounded-lg" />
      {intro && <p className="max-w-prose text-muted">{intro}</p>}
      {children}
    </section>
  );
}

/** A titled part on a card of its own, with the bar as the top of the card. */
export function Panel({
  title,
  icon,
  intro,
  action,
  warm,
  edgeToEdge = false,
  children,
}: Titled & {
  /** Cream instead of blue-grey, for a part that belongs at the side. */
  warm?: boolean;
  children: ReactNode;
} & (
    | { intro?: ReactNode; edgeToEdge?: false }
    // For a table or a list, whose lines reach the card's edges. It has no place for an introduction.
    | { intro?: never; edgeToEdge: true }
  )) {
  return (
    <section aria-label={title} className={`${CARD} flex flex-col`}>
      <TitleBar
        title={title}
        icon={icon}
        action={action}
        warm={warm}
        className="rounded-t-[calc(var(--radius-xl)-1px)]"
      />
      {edgeToEdge ? (
        children
      ) : (
        <div className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
          {intro && <p className="text-sm text-muted">{intro}</p>}
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * Two parts side by side on a wide screen, the first one twice as wide. If only one is there, it takes the whole
 * width. They are equally tall, unless one can be far longer than the other (`uneven`): that would leave a big empty
 * card.
 */
export function Columns({ uneven = false, children }: { uneven?: boolean; children: ReactNode }) {
  return (
    <div
      className={`grid gap-6 *:min-w-0 xl:grid-cols-[2fr_1fr] xl:*:only:col-span-full ${uneven ? "items-start" : ""}`}
    >
      {children}
    </div>
  );
}

/** A wide strip in the two colours of the title bars. A drawing stands at its end where there is room. */
export function Banner({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`flex items-end justify-between gap-8 bg-linear-to-r from-band to-band-warm px-4 sm:px-8 ${className}`}
    >
      <div className="min-w-0 self-center py-6">{children}</div>
      <Books className="mt-4 h-32 w-auto shrink-0 max-md:hidden" />
    </div>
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
