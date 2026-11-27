/**
 * The student's profile: branch, graduation year, CGPA and skills. Once the student has applied to
 * a drive, branch and CGPA are shown as fixed text and sent back unchanged (the server refuses any
 * change to them anyway, D18).
 */
import { saveStudentDetailAction } from "@/app/actions/students";
import { ActionForm } from "@/components/action-form";
import { NumberField, SelectField, TextField } from "@/components/fields";
import { BRANCH_LABEL, BRANCHES, type Branch } from "@/lib/branches";
import type { StudentDetailValues } from "@/lib/demo/students";
import { gradYearRange } from "@/lib/validation";

const LABELS = { branch: "Branch", gradYear: "Graduation year", cgpa: "CGPA", skills: "Skills" };

export function StudentProfileForm({ detail, locked }: { detail: StudentDetailValues | null; locked: boolean }) {
  const { from, to } = gradYearRange();
  const years = Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  // A saved year that has since left the range stays selectable, so saving keeps it (D18).
  if (detail && !years.includes(String(detail.gradYear))) years.unshift(String(detail.gradYear));
  const fixed = locked && detail;

  return (
    <ActionForm action={saveStudentDetailAction} submitLabel="Save profile" fieldLabels={LABELS}>
      {fixed ? (
        <div className="flex flex-col gap-1 rounded border border-zinc-300 p-3 text-sm dark:border-zinc-700">
          <p className="font-medium">Fixed because you have applied to a drive:</p>
          <p>Branch: {BRANCH_LABEL[detail.branch as Branch] ?? detail.branch}</p>
          <p>CGPA: {detail.cgpa}</p>
          <input type="hidden" name="branch" value={detail.branch} />
          <input type="hidden" name="cgpa" value={detail.cgpa} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField
            name="branch"
            label={LABELS.branch}
            options={BRANCHES.map((b) => ({ value: b, label: BRANCH_LABEL[b] }))}
            defaultValue={detail?.branch}
            placeholder="Choose your branch"
          />
          <NumberField name="cgpa" label={LABELS.cgpa} defaultValue={detail?.cgpa} min={0} max={10} step={0.01} />
        </div>
      )}
      <SelectField
        name="gradYear"
        label={LABELS.gradYear}
        options={years.map((y) => ({ value: y, label: y }))}
        defaultValue={detail ? String(detail.gradYear) : undefined}
        placeholder="Choose a year"
      />
      <TextField
        name="skills"
        label={LABELS.skills}
        defaultValue={detail?.skills.join(", ")}
        maxLength={400}
        required={false}
        hint="Separate skills with commas, up to 10."
      />
    </ActionForm>
  );
}
