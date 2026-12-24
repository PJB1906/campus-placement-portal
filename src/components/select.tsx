/** A list to choose from. It draws its own arrow, inside the edge; a browser puts its arrow right on it. */
import type { ComponentProps } from "react";
import { Icon } from "@/components/icons";
import { INPUT } from "@/components/input-style";

export function Select({ className = INPUT, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative block">
      <select {...props} className={`${className} appearance-none pr-10`} />
      <Icon
        name="chevron"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 rotate-90 text-muted"
      />
    </span>
  );
}
