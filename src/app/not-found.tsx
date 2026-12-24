import type { Metadata } from "next";
import { NotFoundText } from "@/components/not-found-text";
import { SitePage } from "@/components/site-page";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <SitePage>
      <NotFoundText />
    </SitePage>
  );
}
