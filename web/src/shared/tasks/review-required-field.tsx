import { useLingui } from "@lingui/react/macro";
import type { AnyFieldApi } from "@tanstack/react-form";

import { CheckboxField } from "@/shared/forms/checkbox-field";

export function ReviewRequiredField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  return <CheckboxField field={field} label={t`Requires review`} />;
}
