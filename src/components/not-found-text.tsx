import Link from "next/link";
import { BUTTON } from "@/components/button-style";

/** What a missing page says below its title, inside and outside the role areas. */
export function NotFoundText() {
  return (
    <>
      <p className="max-w-prose text-muted">
        This page could not be found. It may not exist, or it may belong to someone else&apos;s demo.
      </p>
      {/* As wide as its text, in the grid of a role's area and in the column of a public page. */}
      <Link href="/" className={`self-start justify-self-start ${BUTTON.secondary}`}>
        Go to the home page
      </Link>
    </>
  );
}
