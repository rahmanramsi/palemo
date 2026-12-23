import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import type { DivisionOption } from "@/shared/lookups/divisions";
import { FormField } from "@/shared/forms/form-field";
import { DivisionSelectControl } from "@/shared/pickers/division-select";

export function DivisionField({
  field,
  options,
}: {
  field: AnyFieldApi;
  options: readonly DivisionOption[];
}) {
  const { t } = useLingui();
  const value = useStore(field.store, (s) => String(s.value ?? ""));
  if (options.length === 1) {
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
