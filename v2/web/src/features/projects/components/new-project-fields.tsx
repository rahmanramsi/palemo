// Division and template pickers of the create form: both search the server while open (F-6).
import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import type { ProjectTemplate } from "@/api/generated/model/projectTemplate";
import { useTemplateSearch } from "@/features/projects/queries";
import type { DivisionOption } from "@/shared/lookups/divisions";
import { FormField } from "@/shared/forms/form-field";
import { DivisionSelectControl } from "@/shared/pickers/division-select";
import { REMOTE_LIMIT, RemoteSelectControl, useRemoteSearch } from "@/shared/pickers/remote-select";

export function DivisionField({
  field,
  options,
}: {
  field: AnyFieldApi;
  /** Divisions the user may create projects in (lookup; decides "one division" and the default). */
  options: readonly DivisionOption[];
}) {
  const { t } = useLingui();
  const value = useStore(field.store, (s) => String(s.value ?? ""));
  if (options.length === 1) {
    // One division: nothing to choose; show where the project goes.
    const only = options[0];
    return (
      <div className="grid gap-1 text-sm">
        <span className="font-medium">{t`Division`}</span>
        <span>{only?.name}</span>
      </div>
    );
  }
  return (
    <FormField
      choice
      field={field}
      label={t`Division`}
      required
      description={t`Visible to division members`}
    >
      {(control) => (
        <DivisionSelectControl
          {...control}
          permission="can_create_project"
          value={value || undefined}
          placeholder={t`Choose a division`}
          onValueChange={(next) => field.handleChange(next ?? "")}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function TemplateField({
  field,
  initialTemplate,
  onTemplateChange,
}: {
  field: AnyFieldApi;
  /** The `?template=` template, when it loaded (its name labels the field). */
  initialTemplate: ProjectTemplate | undefined;
  onTemplateChange: (template: ProjectTemplate | undefined) => void;
}) {
  const { t } = useLingui();
  const value = useStore(field.store, (s) => String(s.value ?? ""));
  const known = initialTemplate?.id === value ? initialTemplate.name : undefined;
  const search = useRemoteSearch(value || undefined, known);
  const result = useTemplateSearch(search.q, search.open, REMOTE_LIMIT);
  const templates = result.data?.items;
  return (
    // No helper: the preview beside the form shows what the template copies (W-6, F-r7-031).
    <FormField choice field={field} label={t`Template`}>
      {(control) => (
        <RemoteSelectControl
          {...control}
          search={search}
          value={value || undefined}
          options={templates?.map((tpl) => ({ value: tpl.id, label: tpl.name }))}
          isFetching={result.isFetching}
          error={result.error}
          allLabel={t`Blank project`}
          noneText={t`No templates yet`}
          triggerLabel={t`Show templates`}
          fallbackTitle={t`Template`}
          onValueChange={(next) => {
            field.handleChange(next ?? "");
            onTemplateChange(templates?.find((tpl) => tpl.id === next));
          }}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}
