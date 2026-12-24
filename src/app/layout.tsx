import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { SkipLink } from "@/components/skip-link";
import { UsageBeacon } from "./usage-beacon";

// Next downloads the font when the app is built and serves it itself, so visitors never contact Google.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

const SITE = "Campus Placement Portal";

export const metadata: Metadata = {
  // A page that sets its own title becomes "Reports | Campus Placement Portal".
  title: { default: SITE, template: `%s | ${SITE}` },
  description: "Portfolio demo of a campus placement portal. No real users.",
};

/** The colour of the browser's own bar on a phone: the same as the bar at the top of the page. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#435b76" },
    { media: "(prefers-color-scheme: dark)", color: "#2e4156" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`}>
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
