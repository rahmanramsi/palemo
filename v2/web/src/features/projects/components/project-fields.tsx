import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ProjectTypeInput } from "@/features/projects/components/project-type-input";
import { DESCRIPTION_MAX, NAME_MAX, TYPE_MAX } from "@/features/projects/schemas";
import { DateField } from "@/shared/pickers/date-field";
import { CheckboxField } from "@/shared/forms/checkbox-field";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";

function useText(field: AnyFieldApi): string {
  return useStore(field.store, (s) => (typeof s.value === "string" ? s.value : ""));
}

export function ProjectNameField({ field, label }: { field: AnyFieldApi; label?: string }) {
  const { t } = useLingui();
  const value = useText(field);
  return (
    <FormField field={field} label={label ?? t`Project name`} required>
      {(control) => (
        <Input
          {...control}
          autoComplete="off"
          maxLength={NAME_MAX}
          value={value}
          onChange={(e) => field.handleChange(e.target.value)}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function ProjectDescriptionField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const value = useText(field);
  return (
    <FormField
      field={field}
      label={t`Description`}
      description={<LengthCounter field={field} max={DESCRIPTION_MAX} />}
    >
      {(control) => (
        <Textarea
          {...control}
          size="md"
          maxLength={DESCRIPTION_MAX}
          value={value}
          onChange={(e) => field.handleChange(e.target.value)}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function ProjectTypeField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const value = useText(field);
  return (
    <FormField
      field={field}
      label={t`Project type`}
      description={t`For example “Event” or “Audit”`}
    >
      {(control) => (
        <ProjectTypeInput
          {...control}
          maxLength={TYPE_MAX}
          value={value}
          onValueChange={(next) => field.handleChange(next)}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function ProjectReviewField({
  field,
  disabled,
  editing = false,
}: {
  field: AnyFieldApi;
  disabled?: boolean | undefined;
  editing?: boolean;
}) {
  const { t } = useLingui();
  return (
    <CheckboxField
      field={field}
      label={t`Require review for tasks`}
      help={editing ? t`Applies to tasks added afterwards` : undefined}
      disabled={disabled}
    />
  );
}

export function ProjectDateField({
  field,
  label,
  min,
  description,
  enterKeyHint,
  required = true,
}: {
  field: AnyFieldApi;
  required?: boolean;
  label: string;
  min?: string | undefined;
  description?: string;
  enterKeyHint?: "done" | "next";
}) {
  const value = useText(field);
  return (
    <FormField choice field={field} label={label} required={required} description={description}>
      {(control) => (
        <DateField
          {...control}
          className="sm:w-full"
          value={value}
          onValueChange={field.handleChange}
          onBlur={field.handleBlur}
          min={min || undefined}
          enterKeyHint={enterKeyHint}
        />
      )}
    </FormField>
  );
}
