/** The app's mark and name, on the brand's colour. It leads to the home page. */
import Link from "next/link";
import { Icon } from "@/components/icons";

/** `area`: in the frame of a role's area. There it is the block above the menu, or on a phone only the mark. */
export function Brand({ area = false }: { area?: boolean }) {
  return (
    <Link
      href="/"
      className={`inline-flex items-center gap-3 rounded-lg font-semibold ${area ? "lg:flex-col lg:text-center lg:text-lg lg:leading-snug" : ""}`}
    >
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-raised ${area ? "lg:size-12 lg:rounded-xl" : ""}`}
      >
        <Icon name="cap" className={area ? "size-6 lg:size-8" : "size-6"} />
      </span>
      {/* On a phone there is room for the visitor's name or the site's, not both. */}
      <span className={area ? "max-sm:sr-only" : undefined}>Campus Placement Portal</span>
    </Link>
  );
}
