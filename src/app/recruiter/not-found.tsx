import { NotFoundText } from "@/components/not-found-text";
import { AreaHeader } from "@/components/page-parts";

/** For a job that doesn't exist or belongs to another demo: the recruiter keeps the menu. The title stays "Job" (D23). */
export default function RecruiterNotFound() {
  return (
    <>
      <AreaHeader title="Page not found" />
      <NotFoundText />
    </>
  );
}
