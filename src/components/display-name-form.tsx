import { saveDisplayName } from "@/app/actions/settings";
import { ActionForm } from "@/components/action-form";
import { TextField } from "@/components/fields";
import { Panel } from "@/components/page-parts";

export function DisplayNameForm({ fullName }: { fullName: string }) {
  return (
    <Panel
      title="Your display name"
      icon="user"
      warm
      intro="Shown at the top of your pages, and to the other roles in your demo."
    >
      <ActionForm
        action={saveDisplayName}
        submitLabel="Save name"
        tone="secondary"
        fieldLabels={{ fullName: "Display name" }}
      >
        <TextField name="fullName" label="Display name" defaultValue={fullName} maxLength={60} />
      </ActionForm>
    </Panel>
  );
}
