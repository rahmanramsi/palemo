import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";
import type { ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { DESCRIPTION_MAX, NAME_MAX } from "@/features/projects/schemas";
import { DateField } from "@/shared/pickers/date-field";
import { endBeforeStart } from "@/shared/forms/date-order";
import { MarkdownEditor } from "@/shared/editor/markdown-editor";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";

function useText(field: AnyFieldApi): string {
  return useStore(field.store, (s) => (typeof s.value === "string" ? s.value : ""));
}

export function ProjectNameField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const value = useText(field);
  return (
    <FormField field={field} label={t`Project name`} required>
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
        <MarkdownEditor
          {...control}
          variant="full"
          maxLength={DESCRIPTION_MAX}
          value={value}
          onChange={field.handleChange}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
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
  description?: ReactNode;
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
          minError={endBeforeStart}
          enterKeyHint={enterKeyHint}
        />
      )}
    </FormField>
  );
}
