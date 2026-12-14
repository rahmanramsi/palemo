import { msg } from "@lingui/core/macro";
import { useForm, type AnyFormApi } from "@tanstack/react-form";

import { isProblem } from "@/api/client";
import type { ApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { apiFormOptions, focusFirstInvalidField } from "@/shared/forms/use-api-form-errors";
import { templateFormSchema, type TemplateFormValues } from "@/features/projects/template-schemas";

const defaultValues: TemplateFormValues = {
  name: "",
  description: "",
  project_type: "",
  tasks: [],
};

const duplicateName = msg`A template with this name already exists. Choose another name.`;

/** The template builder's form; typed so the task editor components share one form type. */
export function useTemplateForm(
  errors: ApiFormErrors,
  onSubmit: (value: TemplateFormValues, formApi: AnyFormApi) => Promise<void>,
  /** Edit route: the saved template's values. */
  initialValues: TemplateFormValues = defaultValues,
) {
  return useForm({
    ...apiFormOptions,
    defaultValues: initialValues,
    validators: { onChange: templateFormSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: ({ value, formApi }) => onSubmit(value, formApi),
  });
}

export type TemplateForm = ReturnType<typeof useTemplateForm>;

/** Create/update failure: a duplicate name (409 `conflict`) on the name field, the rest mapped. */
export function handleTemplateSaveError(errors: ApiFormErrors, formApi: AnyFormApi, e: unknown) {
  if (isProblem(e, "conflict", 409)) {
    // Duplicate name (contract: unique per tenant, case-insensitive).
    formApi.setFieldMeta("name", (prev) => ({
      ...prev,
      errorMap: { ...prev.errorMap, onServer: duplicateName },
      errorSourceMap: { ...prev.errorSourceMap, onServer: "field" },
    }));
    focusFirstInvalidField(errors.formRef.current);
    return;
  }
  errors.handleError(formApi, e);
}
