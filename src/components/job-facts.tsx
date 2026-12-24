import { Disclosure } from "@/components/disclosure";
import { Facts, type Fact } from "@/components/page-parts";
import { formatBranches, formatPackageRange } from "@/lib/format";

/** Where a job is, what it pays and whom it is for, then whatever else the page knows about it. */
export function JobFacts({
  job,
  company,
  more = [],
}: {
  job: { location: string; minPackage: number; maxPackage: number; minCgpa: number; branches: string[] };
  company?: string;
  more?: Fact[];
}) {
  const facts: Fact[] = [
    { icon: "pin", name: "Location", value: job.location },
    { icon: "rupee", name: "Package", value: formatPackageRange(job.minPackage, job.maxPackage) },
    { icon: "star", name: "Minimum CGPA", value: job.minCgpa > 0 ? `CGPA ${job.minCgpa} or more` : "Any CGPA" },
    { icon: "cap", name: "Branches", value: formatBranches(job.branches) },
  ];
  if (company) facts.unshift({ icon: "building", name: "Company", value: company });
  return <Facts facts={[...facts, ...more]} />;
}

/** What the recruiter wrote about the job. It opens on request, because it can be long. */
export function JobDescription({ about, children }: { about: string; children: string }) {
  return (
    <Disclosure label="Job description" about={about}>
      <p className="max-w-prose whitespace-pre-line">{children}</p>
    </Disclosure>
  );
}
