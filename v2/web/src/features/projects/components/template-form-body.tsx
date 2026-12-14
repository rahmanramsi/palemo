// The template builder's fields and footer, shared by /projects/templates/new and
// /projects/templates/$templateId/edit (long form on its own route, UX §8.2).
import { useLingui } from "@lingui/react/macro";
import { useStore } from "@tanstack/react-form";
import type { ReactNode } from "react";

import {
  ProjectDescriptionField,
  ProjectNameField,
  ProjectTypeField,
} from "@/features/projects/components/project-fields";
import { TemplateTasksEditor } from "@/features/projects/components/template-tasks-editor";
import type { TemplateForm } from "@/features/projects/use-template-form";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { formColumnClass } from "@/shared/forms/form-page";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { type ApiFormErrors, useUnsavedChanges } from "@/shared/forms/use-api-form-errors";
import { DiscardChangesGuard } from "@/shared/overlays/discard-guard";

export function TemplateFormBody({
  form,
  errors,
  cancel,
  submitLabel,
  pendingLabel,
  onLoadLatest,
}: {
  form: TemplateForm;
  errors: ApiFormErrors;
  /** The Cancel link (back to where the form was opened). */
  cancel: ReactNode;
  submitLabel: string;
  pendingLabel: string;
  /** Edit only: 412 → refetch the template and refill the form from it. */
  onLoadLatest?: () => void;
}) {
  const { t } = useLingui();
  const dirty = useUnsavedChanges(form, errors);
  return (
    <ApiForm form={form} formRef={errors.formRef} className="grid max-w-3xl gap-8">
      {/* Single-line fields share the form column width; only the task plan is wider (F-r5-040). */}
      <section aria-labelledby="template-details-heading" className={formColumnClass}>
        <h2 id="template-details-heading" className="sr-only">
          {t`Template details`}
        </h2>
        <RequiredNote />
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          {...(onLoadLatest ? { onLoadLatest } : {})}
        />
        <form.Field name="name">
          {(field) => <ProjectNameField field={field} label={t`Template name`} />}
        </form.Field>
        <form.Field name="description">
          {(field) => <ProjectDescriptionField field={field} />}
        </form.Field>
        <form.Field name="project_type">{(field) => <ProjectTypeField field={field} />}</form.Field>
      </section>

      <TemplateTasksEditor form={form} />

      {/* Sticks above the phone bottom nav and timer strip (--shell-bottom-h, 0 from md); base.css
          adds its height to the scroll padding so focused fields stay above it (WCAG 2.4.11). */}
      <div
        data-sticky-footer
        className="sticky bottom-(--shell-bottom-h) z-10 -mx-4 flex flex-col-reverse gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:mx-0 sm:flex-row sm:px-0"
      >
        {cancel}
        <SubmitButton form={form} pendingLabel={pendingLabel}>
          {submitLabel}
        </SubmitButton>
      </div>
      <DiscardChangesGuard dirty={dirty} />
    </ApiForm>
  );
}
