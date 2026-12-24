/** The app's mark and name. It leads to the home page. */
import Link from "next/link";
import { Icon } from "@/components/icons";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="inline-flex items-center gap-3 rounded-lg font-heading font-semibold">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary">
        <Icon name="cap" className="size-6" />
      </span>
      {/* Above a page there is room for the visitor's name or the site's, not both. */}
      <span className={compact ? "max-lg:sr-only" : undefined}>Campus Placement Portal</span>
    </Link>
  );
}
