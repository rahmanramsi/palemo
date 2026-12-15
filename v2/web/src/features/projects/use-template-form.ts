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

export function useTemplateForm(
  errors: ApiFormErrors,
  onSubmit: (value: TemplateFormValues, formApi: AnyFormApi) => Promise<void>,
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

export function handleTemplateSaveError(errors: ApiFormErrors, formApi: AnyFormApi, e: unknown) {
  if (isProblem(e, "conflict", 409)) {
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
