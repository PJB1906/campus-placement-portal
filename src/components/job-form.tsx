/**
 * The job form, for posting and editing. Once a drive is approved, package, CGPA and branches are
 * shown as fixed text and sent back unchanged (the server refuses any change to them anyway).
 */
import { ActionForm } from "@/components/action-form";
import { CheckboxGroup, NumberField, TextArea, TextField } from "@/components/fields";
import type { ActionState } from "@/lib/auth/action-core";
import { BRANCH_LABEL, BRANCHES } from "@/lib/branches";
import type { JobView } from "@/lib/demo/jobs";
import { formatBranches, formatPackageRange } from "@/lib/format";

const LABELS = {
  title: "Job title",
  description: "Description",
  location: "Location",
  minPackage: "Minimum package",
  maxPackage: "Maximum package",
  minCgpa: "Minimum CGPA",
  branches: "Branches",
  jobId: "Job",
};

export function JobForm({
  action,
  submitLabel,
  job,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  submitLabel: string;
  job?: JobView;
}) {
  return (
    <ActionForm action={action} submitLabel={submitLabel} fieldLabels={LABELS}>
      {job && <input type="hidden" name="jobId" value={job.id} />}
      <TextField name="title" label={LABELS.title} defaultValue={job?.title} maxLength={100} />
      <TextArea name="description" label={LABELS.description} defaultValue={job?.description} maxLength={2000} />
      <TextField name="location" label={LABELS.location} defaultValue={job?.location} maxLength={100} />
      {job?.locked ? (
        <div className="flex flex-col gap-1 rounded border border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <p className="font-medium">Fixed because a drive for this job is approved:</p>
          <p>Package: {formatPackageRange(job.minPackage, job.maxPackage)}</p>
          <p>Minimum CGPA: {job.minCgpa > 0 ? job.minCgpa : "none"}</p>
          <p>Branches: {formatBranches(job.branches)}</p>
          <input type="hidden" name="minPackage" value={job.minPackage} />
          <input type="hidden" name="maxPackage" value={job.maxPackage} />
          <input type="hidden" name="minCgpa" value={job.minCgpa} />
          {job.branches.map((b) => (
            <input key={b} type="hidden" name="branches" value={b} />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <NumberField
              name="minPackage"
              label={`${LABELS.minPackage} (₹ a year)`}
              defaultValue={job?.minPackage}
              min={1}
              max={100_000_000}
              step={1}
            />
            <NumberField
              name="maxPackage"
              label={`${LABELS.maxPackage} (₹ a year)`}
              defaultValue={job?.maxPackage}
              min={1}
              max={100_000_000}
              step={1}
            />
          </div>
          <NumberField
            name="minCgpa"
            label={LABELS.minCgpa}
            defaultValue={job && job.minCgpa > 0 ? job.minCgpa : ""}
            min={0}
            max={10}
            step={0.01}
            required={false}
            hint="Leave empty for no minimum."
          />
          <CheckboxGroup
            name="branches"
            legend={LABELS.branches}
            options={BRANCHES.map((b) => ({ value: b, label: BRANCH_LABEL[b] }))}
            checked={job?.branches}
            required={false}
            hint="Tick none to accept every branch."
          />
        </>
      )}
    </ActionForm>
  );
}
