import Link from "next/link";
import { BUTTON } from "@/components/button-style";

/** What a missing page says below its title, inside and outside the role areas. */
export function NotFoundText() {
  return (
    <div className="flex flex-col items-start gap-6">
      <p className="max-w-prose text-muted">
        This page could not be found. It may not exist, or it may belong to someone else&apos;s demo.
      </p>
      <Link href="/" className={BUTTON.secondary}>
        Go to the home page
      </Link>
    </div>
  );
}
