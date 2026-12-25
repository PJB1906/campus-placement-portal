/**
 * A plant beside a pile of books with a graduate's cap on it, drawn for this app. It is only there to look at, so
 * screen readers skip it, and it uses the site's accent colours.
 */
const STEM = "#5f8570";
const LEAF = "#8fb59d";
const LEAF_DARK = "#6c957c";
const POT = "#ffffff";
const POT_SHADE = "#dfe4e8";
const PAGES = "#fdf8ee";
const PAGE_LINES = "#d9d2c3";
const CAP_SHADE = "var(--primary-strong)";
const CAP = "var(--brand)";
const BOOK_COVER = "var(--chart)";
const OCHRE = "#dcae72";

export function Books({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" viewBox="76 16 220 138" fill="none" className={className}>
      {/* The plant. */}
      <path d="M112 118c-1-26 0-44 3-66" stroke={STEM} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M115 54c-9-9-9-24 0-36 10 11 11 26 0 36Z" fill={LEAF} />
      <path d="M113 84c-15 2-28-7-33-23 17-1 30 7 33 23Z" fill={LEAF} />
      <path d="M114 74c12-1 25-9 28-25-16 0-28 9-28 25Z" fill={LEAF_DARK} />
      <path d="M112 106c-13 3-24-2-31-14 14-4 27 2 31 14Z" fill={LEAF_DARK} />
      <path d="M112 98c12 0 23-6 28-19-15-2-27 6-28 19Z" fill={LEAF} />
      <path d="M90 112h44v7a3 3 0 0 1-3 3H93a3 3 0 0 1-3-3v-7Z" fill={POT} />
      <path d="M94 122h36l-4 27a4 4 0 0 1-4 3h-20a4 4 0 0 1-4-3l-4-27Z" fill={POT} />
      <path d="M94 122h36l-1 6H95l-1-6Z" fill={POT_SHADE} />
      {/* The books, from the bottom up. */}
      <path d="M158 126h124a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H158a13 13 0 0 1 0-26Z" fill={CAP_SHADE} />
      <path d="M162 131h124v16H162a8 8 0 0 1 0-16Z" fill={PAGES} />
      <path d="M170 100h118a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H170a13 13 0 0 1 0-26Z" fill={OCHRE} />
      <path d="M174 105h118v16H174a8 8 0 0 1 0-16Z" fill={PAGES} />
      <path d="M164 76h112a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H164a12 12 0 0 1 0-24Z" fill={BOOK_COVER} />
      <path d="M168 80.5h112v15H168a7.5 7.5 0 0 1 0-15Z" fill={PAGES} />
      <path
        d="M164 136.5h122M163 141.5h123M176 110.5h116M175 115.5h117M170 85.5h110M169 90.5h111"
        stroke={PAGE_LINES}
        strokeWidth="1.2"
      />
      {/* The cap. */}
      <path d="M196 50v17c0 6 11 10 26 10s26-4 26-10V50l-26 11-26-11Z" fill={CAP_SHADE} />
      <path d="M222 20 172 41l50 21 50-21-50-21Z" fill={CAP} />
      <path d="M222 41 262 45v20" stroke={OCHRE} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M258.5 64h7l1.5 11h-10l1.5-11Z" fill={OCHRE} />
    </svg>
  );
}
