import type { Metadata } from "next";
import { NotFoundText } from "@/components/not-found-text";

export const metadata: Metadata = { title: "Page not found" };

/** For a job that doesn't exist or belongs to another demo: the recruiter keeps the menu. */
export default function RecruiterNotFound() {
  return <NotFoundText />;
}
