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
        {children}
        {/* It reads the current path, which is only known per request. */}
        <Suspense fallback={null}>
          <UsageBeacon />
        </Suspense>
      </body>
    </html>
  );
}
