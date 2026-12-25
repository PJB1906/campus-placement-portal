import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { Messages } from "@/components/messages";
import { SkipLink } from "@/components/skip-link";
import { BRAND_COLOR, SITE_ABOUT, SITE_NAME, SITE_URL } from "@/lib/site";
import { UsageBeacon } from "./usage-beacon";

// Next downloads the font when the app is built and serves it itself, so visitors never contact Google.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // A page that sets its own title becomes "Reports | Campus Placement Portal".
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: SITE_ABOUT,
  // What a chat or a social network shows for a link to the site, beside the picture (opengraph-image.jpg).
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

// The browser bar on a phone uses the same colour as the site header.
export const viewport: Viewport = { themeColor: BRAND_COLOR, colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${inter.variable}`}>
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
