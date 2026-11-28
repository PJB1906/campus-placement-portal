import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { UsageBeacon } from "./usage-beacon";

const SITE = "Campus Placement Portal";

export const metadata: Metadata = {
  // A page that sets its own title becomes "Reports | Campus Placement Portal".
  title: { default: SITE, template: `%s | ${SITE}` },
  description: "Portfolio demo of a campus placement portal. No real users.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {/* The first stop for a keyboard user: jumps past the navigation to the page's own content. */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-zinc-900 focus:px-4 focus:py-2 focus:text-white dark:focus:bg-zinc-100 dark:focus:text-zinc-900"
        >
          Skip to main content
        </a>
        {children}
        {/* It reads the current path, which is only known per request. */}
        <Suspense fallback={null}>
          <UsageBeacon />
        </Suspense>
      </body>
    </html>
  );
}
