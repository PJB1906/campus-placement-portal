import { saveDisplayName } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { TextField } from "@/components/fields";

export function DisplayNameForm({ fullName }: { fullName: string }) {
  return (
    <section aria-labelledby="name-heading" className="flex flex-col gap-3">
      <h2 id="name-heading" className="text-lg font-semibold">
        Your display name
      </h2>
      <ActionForm action={saveDisplayName} submitLabel="Save name" fieldLabels={{ fullName: "Display name" }}>
        <TextField name="fullName" label="Display name" defaultValue={fullName} maxLength={60} />
      </ActionForm>
    </section>
  );
}
