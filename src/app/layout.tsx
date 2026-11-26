import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Campus Placement Portal",
  description: "Portfolio demo of a campus placement portal. No real users.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
