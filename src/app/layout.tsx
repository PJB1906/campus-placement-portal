import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { UsageBeacon } from "./usage-beacon";

export const metadata: Metadata = {
  title: "Campus Placement Portal",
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
