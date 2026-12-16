import { useLingui } from "@lingui/react/macro";
import type { AnyFieldApi } from "@tanstack/react-form";

import { CheckboxField } from "@/shared/forms/checkbox-field";

export function ReviewRequiredField({
  field,
  requiredByParent,
  locked = false,
}: {
  field: AnyFieldApi;
  requiredByParent: boolean;
  locked?: boolean;
}) {
  const { t } = useLingui();
  const help = requiredByParent
    ? t`Required by the project or objective`
    : locked
      ? t`Only a supervisor or the person who required it can change it`
      : undefined;
  return (
    <CheckboxField
      field={field}
      label={t`Requires review`}
      help={help}
      disabled={requiredByParent || locked}
      checked={requiredByParent ? true : undefined}
    />
  );
}
