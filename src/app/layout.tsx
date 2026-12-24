import type { Metadata, Viewport } from "next";
import { Lexend, Source_Sans_3 } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { SkipLink } from "@/components/skip-link";
import { UsageBeacon } from "./usage-beacon";

// Next downloads both fonts when the app is built and serves them itself, so visitors never contact Google.
const lexend = Lexend({ subsets: ["latin"], variable: "--font-lexend" });
const sourceSans = Source_Sans_3({ subsets: ["latin"], variable: "--font-source-sans" });

const SITE = "Campus Placement Portal";

export const metadata: Metadata = {
  // A page that sets its own title becomes "Reports | Campus Placement Portal".
  title: { default: SITE, template: `%s | ${SITE}` },
  description: "Portfolio demo of a campus placement portal. No real users.",
};

/** The colour of the browser's own bar on a phone: the same as the bar at the top of the page. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1f2e" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${lexend.variable} ${sourceSans.variable}`}>
      <body className="flex min-h-full flex-col">
        <SkipLink />
        {children}
        {/* It reads the current path, which is only known per request. */}
        <Suspense fallback={null}>
          <UsageBeacon />
        </Suspense>
      </body>
    </html>
  );
}
