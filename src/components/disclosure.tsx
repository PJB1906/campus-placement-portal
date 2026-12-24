/** A part of a page that opens on request: a step that is rare or can't be undone, or details few people need. */
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";

/** Closed parts side by side; each takes the whole width once it is open. */
export function Disclosures({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-start gap-2">{children}</div>;
}

export function Disclosure({
  label,
  about,
  children,
}: {
  label: string;
  /** What the label is about, for screen readers, where the same label repeats on a page. */
  about?: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-lg border border-control bg-card open:w-full open:border-border">
      <summary className="flex list-none items-center gap-2 rounded-lg px-3 py-2 font-medium text-muted transition-colors duration-150 hover:bg-subtle hover:text-foreground [&::-webkit-details-marker]:hidden">
        <Icon name="chevron" className="size-4 transition-transform duration-150 group-open:rotate-90" />
        <span>
          {label}
          {about && <span className="sr-only">: {about}</span>}
        </span>
      </summary>
      <div className="border-t border-border p-4 group-open:animate-unfold">{children}</div>
    </details>
  );
}
