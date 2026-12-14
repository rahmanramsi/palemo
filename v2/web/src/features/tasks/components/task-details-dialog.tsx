// Lazy chunk: "Edit details" (title, description, priority) from the task header's "More" menu
// (D-7: a small group of 3 fields → responsive dialog, UX §8.2; URL `?edit=details`). PATCH
// /tasks/{id} with If-Match; only changed fields are sent.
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
  /** Live record from the query cache (the form's values follow it after "Load latest version"). */
  task: TaskDetail;
  open: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const { patch } = usePatchTask();

  // The version the user edits against goes into If-Match (D-guidelines): pinned when the dialog
  // opens, so a background refetch never hides someone else's save; replaced only by
  // "Load latest version".
  const [pinned, setPinned] = useState<Pick<TaskDetail, "id" | "version">>(() => ({
    id: task.id,
    version: task.version,
  }));
  const [baseline] = useState(() => ({
    title: task.title,
    description: task.description ?? "",
    priority: task.priority as TaskPriority,
  }));
  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      title: task.title,
      description: task.description ?? "",
      priority: task.priority as TaskPriority,
    },
    validators: { onChange: taskDetailsSchema },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const data: TaskChanges = {};
      const title = value.title.trim();
      const description = textOrNull(value.description);
      // Only fields the user changed: after a 412 and "Load latest version" the untouched fields
      // still hold the old values and must not overwrite someone else's change.
      // Compare with what the user saw when the form opened (`baseline`), not with
      // form.options.defaultValues: TanStack Form replaces those with the refetched record after
      // "Load latest version", which would make every stale field look changed.
      const base = baseline;
      if (value.title !== base?.title && title !== task.title) data.title = title;
      if (value.description !== base?.description && description !== task.description) {
        data.description = description;
      }
      if (value.priority !== base?.priority && value.priority !== task.priority) {
        data.priority = value.priority;
      }
      if (Object.keys(data).length === 0) return onClose({ force: true });
      try {
        await patch(pinned, data);
        // No toast: the saved values show on the task page at once (W-27).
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
                setPinned({ id: latest.id, version: latest.version }),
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
