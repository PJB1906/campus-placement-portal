import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { Messages } from "@/components/messages";
import { SkipLink } from "@/components/skip-link";
import { SITE_ABOUT, SITE_NAME, SITE_URL } from "@/lib/site";
import { THEME_SCRIPT } from "@/lib/theme";
import { UsageBeacon } from "./usage-beacon";

// Next downloads the font when the app is built and serves it itself, so visitors never contact Google.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // A page that sets its own title becomes "Reports | Campus Placement Portal".
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: SITE_ABOUT,
  // What a chat or a social network shows for a link to the site, beside the picture (opengraph-image.png).
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

/**
 * The colour of the browser's own bar on a phone: that of the bar at the top of the page. It follows the device, also
 * for a visitor who has chosen the other theme.
 */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#435b76" },
    { media: "(prefers-color-scheme: dark)", color: "#2e4156" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The script in the head may have set the visitor's theme on this element before React sees it.
    <html lang="en" className={`h-full antialiased ${inter.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <SkipLink />
        {children}
        {/* Both read the current path, which is only known per request. */}
        <Suspense fallback={null}>
          <Messages />
          <UsageBeacon />
        </Suspense>
      </body>
    </html>
  );
}
