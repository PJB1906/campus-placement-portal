/** Leads through a list that is split into pages. On a phone there is room for the way forward and back only. */
import Link from "next/link";
import { BUTTON } from "@/components/button-style";
import { Icon } from "@/components/icons";
import { pageNumbers } from "@/lib/application-list";

export function ListPages({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages === 1) return null;
  return (
    <nav aria-label="Pages of the list" className="flex flex-wrap items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={href(page - 1)} className={BUTTON.secondary}>
          <Icon name="back" />
          Previous
        </Link>
      ) : (
        <span />
      )}
      <p className="text-sm text-muted sm:hidden">
        Page {page} of {pages}
      </p>
      <ol className="flex items-center gap-1 max-sm:hidden">
        {pageNumbers(page, pages).map((n, i) => (
          <li key={n ?? `gap-${i}`}>
            {n === null ? (
              <span aria-hidden="true" className="px-1 text-muted">
                …
              </span>
            ) : (
              <Link
                href={href(n)}
                aria-label={`Page ${n}`}
                aria-current={n === page ? "page" : undefined}
                className="flex size-10 items-center justify-center rounded-lg font-medium text-muted transition-colors duration-150 not-aria-[current]:hover:bg-subtle not-aria-[current]:hover:text-foreground aria-[current]:bg-brand aria-[current]:text-on-brand"
              >
                {n}
              </Link>
            )}
          </li>
        ))}
      </ol>
      {page < pages ? (
        <Link href={href(page + 1)} className={BUTTON.secondary}>
          Next
          <Icon name="arrow" />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
