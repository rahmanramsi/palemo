// Cancel a project (part of the lazy status-dialog chunk): PATCH `status: cancelled` with the
// required reason (`status_reason`, 1–500 characters after trimming) and If-Match. The reason is
// shown in the project's banner ("Cancelled <date> by <name> · <reason>").
import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { z } from "zod";

import { isConflictError } from "@/api/client";
import type { ProjectDetail } from "@/api/generated/model/projectDetail";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast-manager";
import { useUpdateProject } from "@/features/projects/mutations";
import { fetchLatestProject } from "@/features/projects/queries";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";

/** Contract `ProjectUpdate.status_reason`: 1–500 characters after trimming. */
export const STATUS_REASON_MAX = 500;

const schema = z.object({ status_reason: z.string().trim().min(1).max(STATUS_REASON_MAX) });

export default function ProjectCancelDialog({
  project,
  open,
  onOpenChange,
}: {
  project: ProjectDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const update = useUpdateProject();
  const errors = useApiFormErrors();
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const name = project.name;
  const form = useForm({
    ...apiFormOptions,
    defaultValues: { status_reason: "" },
    validators: { onChange: schema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      try {
        await update.save(project, {
          status: "cancelled",
          status_reason: value.status_reason.trim(),
        });
      } catch (e) {
        errors.handleError(form, e);
        return;
      }
      toast.add({ type: "success", title: t`Project cancelled` });
      onOpenChange(false);
    },
  });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          errors.clear();
          form.reset();
        }
        onOpenChange(next);
      }}
      title={t`Cancel project “${name}”?`}
      description={t`The project becomes view only until it is made active again.`}
      confirmLabel={t`Cancel project`}
      // "Cancel" would share its verb with "Cancel project" (W-28): the dismiss keeps the project.
      cancelLabel={t`Keep project`}
      destructive
      pending={update.isPending}
      initialFocus={reasonRef}
      onConfirm={() => void form.handleSubmit()}
    >
      <ApiForm form={form} formRef={errors.formRef} className="grid gap-3">
        <FormErrorAlert
          error={errors.error}
          unmappedFieldErrors={errors.unmappedFieldErrors}
          {...(isConflictError(errors.error)
            ? {
                onLoadLatest: () => {
                  errors.clear();
                  void fetchLatestProject(queryClient, project.id);
                },
              }
            : {})}
        />
        <form.Field name="status_reason">
          {(field) => (
            <FormField
              field={field}
              label={t`Reason`}
              required
              description={<LengthCounter field={field} max={STATUS_REASON_MAX} />}
            >
              {(control) => (
                <Textarea
                  {...control}
                  ref={reasonRef}
                  size="md"
                  maxLength={STATUS_REASON_MAX}
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  onBlur={field.handleBlur}
                />
              )}
            </FormField>
          )}
        </form.Field>
      </ApiForm>
    </ConfirmDialog>
  );
}
