import type { Metadata } from "next";
import { NotFoundText } from "@/components/not-found-text";
import { PageHeader } from "@/components/page-parts";
import { PublicPage } from "@/components/public-page";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <PublicPage>
      <PageHeader title="Page not found" />
      <NotFoundText />
    </PublicPage>
  );
}
