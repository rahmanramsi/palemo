import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { TaskPriority } from "@/api/generated/model/taskPriority";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  taskPriorityLabels as priorityLabels,
  taskPriorityOptions as priorityOptions,
} from "@/shared/display/task-priority";
import { usePatchTask, type TaskChanges } from "@/features/tasks/mutations";
import { fetchLatestTask } from "@/features/tasks/queries";
import {
  DESCRIPTION_MAX,
  taskDetailsSchema,
  textOrNull,
  TITLE_MAX,
} from "@/features/tasks/schemas";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { LengthCounter } from "@/shared/forms/length-counter";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import { ReviewRequiredField } from "@/shared/tasks/review-required-field";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";

export default function TaskDetailsDialog({
  task,
  open,
  onClose,
}: {
  task: TaskDetail;
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const { patch } = usePatchTask();

  const [ifMatchTarget, setIfMatchTarget] = useState<Pick<TaskDetail, "id" | "version">>(() => ({
    id: task.id,
    version: task.version,
  }));
  const [valuesWhenOpened] = useState(() => ({
    title: task.title,
    description: task.description ?? "",
    priority: task.priority as TaskPriority,
    review_required: task.review_required,
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      title: task.title,
      description: task.description ?? "",
      priority: task.priority as TaskPriority,
      review_required: task.review_required,
    },
    validators: { onChange: taskDetailsSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const data: TaskChanges = {};
      const title = value.title.trim();
      const description = textOrNull(value.description);
      const base = valuesWhenOpened;
      if (value.title !== base?.title && title !== task.title) data.title = title;
      if (value.description !== base?.description && description !== task.description) {
        data.description = description;
      }
      if (value.priority !== base?.priority && value.priority !== task.priority) {
        data.priority = value.priority;
      }
      if (
        value.review_required !== base?.review_required &&
        value.review_required !== task.review_required &&
        !task.review_required_by_parent
      ) {
        data.review_required = value.review_required;
      }
      if (Object.keys(data).length === 0) return onClose({ force: true });
      try {
        await patch(ifMatchTarget, data);
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e);
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const priorityItems = priorityOptions.map((value) => ({
    value,
    label: i18n._(priorityLabels[value]),
  }));

  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Edit details`} dirty={dirty}>
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <RequiredNote />
          <FormErrorAlert
            error={errors.error}
            unmappedFieldErrors={errors.unmappedFieldErrors}
            onLoadLatest={() => {
              errors.clear();
              void fetchLatestTask(queryClient, task.id).then((latest) =>
                setIfMatchTarget({ id: latest.id, version: latest.version }),
              );
            }}
          />
          <form.Field name="title">
            {(field) => (
              <FormField field={field} label={t`Title`} required>
                {(control) => (
                  <Input
                    {...control}
                    autoComplete="off"
                    maxLength={TITLE_MAX}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          <form.Field name="description">
            {(field) => (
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
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          <form.Field name="priority">
            {(field) => (
              <FormField choice field={field} label={t`Priority`} required>
                {({ name, required, ...control }) => (
                  <Select
                    name={name}
                    required={required ?? false}
                    value={field.state.value}
                    items={priorityItems}
                    onValueChange={(value) => {
                      if (value) field.handleChange(value as TaskPriority);
                    }}
                  >
                    <SelectTrigger
                      {...control}
                      className="w-full sm:w-56"
                      onBlur={field.handleBlur}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {priorityItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            )}
          </form.Field>
          <form.Field name="review_required">
            {(field) => (
              <ReviewRequiredField
                field={field}
                requiredByParent={task.review_required_by_parent}
                locked={task.permissions?.can_change_review_required !== true}
              />
            )}
          </form.Field>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          <SubmitButton form={form} pendingLabel={t`Saving…`}>
            {t`Save details`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
