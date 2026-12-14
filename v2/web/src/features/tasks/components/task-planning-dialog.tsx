// Lazy chunk: "Edit assignee and dates", or "Assign task" when opened for an unassigned task from
// the header's "Assign task" (trigger = title = submit, IA-27, F-r5-029) (D-7: a small group of 3 fields → responsive dialog, UX §8.2;
// URL `?edit=planning`). PATCH /tasks/{id} with If-Match sends only the changed fields. The
// assignee must be an active member of the task's division (422).
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { TaskDetail } from "@/api/generated/model/taskDetail";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { Button } from "@/components/ui/button";
import { usePatchTask, type TaskChanges } from "@/features/tasks/mutations";
import { fetchLatestTask } from "@/features/tasks/queries";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { DateField } from "@/shared/pickers/date-field";
import { PeoplePicker } from "@/shared/pickers/people-picker";

type PlanningValues = {
  assignee: UserSummary | null;
  start_date: string;
  due_date: string;
};

function valuesOf(task: TaskDetail): PlanningValues {
  return {
    assignee: task.assignee,
    start_date: task.start_date ?? "",
    due_date: task.due_date ?? "",
  };
}

export default function TaskPlanningDialog({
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
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const { patch } = usePatchTask();
  // What the user saw when the dialog opened: after a 412 and "Load latest version" the untouched
  // fields still hold the old values and must not overwrite someone else's change.
  const [baseline, setBaseline] = useState(() => valuesOf(task));
  // The version sent in If-Match: the one the user saw when the dialog opened, so a background
  // refetch never hides someone else's save; replaced only by "Load latest version".
  const [pinned, setPinned] = useState(() => ({ id: task.id, version: task.version }));
  // Named once per opening, so the title doesn't flip while the dialog closes after assigning.
  const [assigning, setAssigning] = useState(() => !task.assignee);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setAssigning(!task.assignee);
      setPinned({ id: task.id, version: task.version });
    }
  }
  const form = useForm({
    ...apiFormOptions,
    defaultValues: valuesOf(task),
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const data: TaskChanges = {};
      const assigneeId = value.assignee?.id ?? null;
      const start = value.start_date || null;
      const due = value.due_date || null;
      const touched = (k: keyof PlanningValues) =>
        k === "assignee"
          ? (value.assignee?.id ?? null) !== (baseline.assignee?.id ?? null)
          : value[k] !== baseline[k];
      if (touched("assignee") && assigneeId !== task.assignee_id) data.assignee_id = assigneeId;
      if (touched("start_date") && start !== task.start_date) data.start_date = start;
      if (touched("due_date") && due !== task.due_date) data.due_date = due;
      if (Object.keys(data).length === 0) return onClose({ force: true });
      try {
        await patch(pinned, data);
        // No toast: the saved values show on the task page at once (W-27).
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e, { assignee_id: "assignee" });
      }
    },
  });
  const unsaved = useUnsavedChanges(form, errors);
  // Compared with the task as saved, the way it is sent (assignee id, dates): the people picker may
  // hand back the same person as an object of another shape, and a reopened dialog still holds
  // the values saved last time; neither is a change (F-r3-025).
  const current = valuesOf(task);
  const changed = useStore(
    form.store,
    (s) =>
      (s.values.assignee?.id ?? null) !== (current.assignee?.id ?? null) ||
      s.values.start_date !== current.start_date ||
      s.values.due_date !== current.due_date,
  );
  const dirty = unsaved && changed;
  const startDate = useStore(form.store, (s) => s.values.start_date);

  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      // The next opening starts from the task as it is then (after the exit animation).
      onClosed={() => {
        const latest = valuesOf(task);
        form.reset(latest);
        setBaseline(latest);
        errors.clear();
      }}
      title={assigning ? t`Assign task` : t`Edit assignee and dates`}
      dirty={dirty}
    >
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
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
          <form.Field name="assignee">
            {(field) => (
              <FormField
                choice
                field={field}
                label={t`Assignee`}
                description={t`Members of ${task.context.division_name} only`}
              >
                {(control) => (
                  <PeoplePicker
                    control={control}
                    value={field.state.value}
                    onValueChange={field.handleChange}
                    onBlur={field.handleBlur}
                    filters={{ division_id: task.division_id }}
                    placeholder={t`Unassigned`}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field name="start_date">
              {(field) => (
                <FormField choice field={field} label={t`Start date`}>
                  {(control) => (
                    <DateField
                      {...control}
                      value={field.state.value}
                      onValueChange={field.handleChange}
                      onBlur={field.handleBlur}
                      className="sm:w-full"
                    />
                  )}
                </FormField>
              )}
            </form.Field>
            <form.Field name="due_date">
              {(field) => (
                <FormField choice field={field} label={t`Due date`}>
                  {(control) => (
                    <DateField
                      {...control}
                      min={startDate || undefined}
                      value={field.state.value}
                      onValueChange={field.handleChange}
                      onBlur={field.handleBlur}
                      className="sm:w-full"
                    />
                  )}
                </FormField>
              )}
            </form.Field>
          </div>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          <SubmitButton form={form} pendingLabel={t`Saving…`}>
            {assigning ? t`Assign task` : t`Save assignee and dates`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
