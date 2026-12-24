import Link from "next/link";
import { BUTTON } from "@/components/button-style";
import { PageHeader } from "@/components/page-parts";

/** What a missing page says, inside and outside the role areas. */
export function NotFoundText() {
  return (
    <>
      <PageHeader title="Page not found">
        This page could not be found. It may not exist, or it may belong to someone else&apos;s demo.
      </PageHeader>
      <Link href="/" className={`self-start ${BUTTON.secondary}`}>
        Go to the home page
      </Link>
    </>
  );
}
