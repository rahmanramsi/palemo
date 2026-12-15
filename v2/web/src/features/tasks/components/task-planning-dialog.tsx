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
import { orderedPics } from "@/shared/display/pic-avatars";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { PIC_MAX, REVIEWER_MAX } from "@/shared/tasks/schema";

type PlanningValues = {
  assignees: UserSummary[];
  reviewers: UserSummary[];
  start_date: string;
  due_date: string;
};

function valuesOf(task: TaskDetail): PlanningValues {
  return {
    assignees: orderedPics(task.assignees),
    reviewers: task.reviewer_source === "task" ? task.reviewers : [],
    start_date: task.start_date ?? "",
    due_date: task.due_date ?? "",
  };
}

const idsOf = (people: readonly UserSummary[]) => people.map((p) => p.id).join();

export default function TaskPlanningDialog({
  task,
  open,
  reviewerOnly = false,
  onClose,
}: {
  task: TaskDetail;
  open: boolean;
  reviewerOnly?: boolean;
  onClose: (options?: { force?: boolean }) => void;
}) {
  const { t } = useLingui();
  const queryClient = useQueryClient();
  const errors = useApiFormErrors();
  const { patch } = usePatchTask();
  const [valuesWhenOpened, setValuesWhenOpened] = useState(() => valuesOf(task));
  const [ifMatchTarget, setIfMatchTarget] = useState(() => ({
    id: task.id,
    version: task.version,
  }));
  const [assigning, setAssigning] = useState(() => task.assignees.length === 0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setAssigning(task.assignees.length === 0);
      setIfMatchTarget({ id: task.id, version: task.version });
    }
  }
  const canSetReviewers = task.permissions?.can_set_reviewers === true;
  const defaultReviewers =
    task.reviewer_source !== "task" ? task.reviewers.map((p) => p.name).join(", ") : "";
  const form = useForm({
    ...apiFormOptions,
    defaultValues: valuesOf(task),
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const data: TaskChanges = {};
      const start = value.start_date || null;
      const due = value.due_date || null;
      const touched = (k: keyof PlanningValues) => {
        const now = value[k];
        const before = valuesWhenOpened[k];
        return typeof now === "string" || typeof before === "string"
          ? now !== before
          : idsOf(now) !== idsOf(before);
      };
      const current = valuesOf(task);
      if (touched("assignees") && idsOf(value.assignees) !== idsOf(current.assignees))
        data.assignee_ids = value.assignees.map((p) => p.id);
      if (
        canSetReviewers &&
        touched("reviewers") &&
        idsOf(value.reviewers) !== idsOf(current.reviewers)
      )
        data.reviewer_ids = value.reviewers.map((p) => p.id);
      if (touched("start_date") && start !== task.start_date) data.start_date = start;
      if (touched("due_date") && due !== task.due_date) data.due_date = due;
      if (Object.keys(data).length === 0) return onClose({ force: true });
      try {
        await patch(ifMatchTarget, data);
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e, {
          assignee_id: "assignees",
          assignee_ids: "assignees",
          reviewer_ids: "reviewers",
        });
      }
    },
  });
  const unsaved = useUnsavedChanges(form, errors);
  const current = valuesOf(task);
  const changed = useStore(
    form.store,
    (s) =>
      idsOf(s.values.assignees) !== idsOf(current.assignees) ||
      idsOf(s.values.reviewers) !== idsOf(current.reviewers) ||
      s.values.start_date !== current.start_date ||
      s.values.due_date !== current.due_date,
  );
  const dirty = unsaved && changed;
  const startDate = useStore(form.store, (s) => s.values.start_date);

  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      onClosed={() => {
        const latest = valuesOf(task);
        form.reset(latest);
        setValuesWhenOpened(latest);
        errors.clear();
      }}
      title={reviewerOnly ? t`Change reviewer` : assigning ? t`Assign task` : t`Edit PIC and dates`}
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
                setIfMatchTarget({ id: latest.id, version: latest.version }),
              );
            }}
          />
          {reviewerOnly ? null : (
            <form.Field name="assignees">
              {(field) => (
                <FormField
                  choice
                  field={field}
                  label={t`PIC`}
                  description={t`Members of ${task.context.division_name} only`}
                >
                  {(control) => (
                    <PeoplePicker
                      multiple
                      control={control}
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next.slice(0, PIC_MAX))}
                      onBlur={field.handleBlur}
                      filters={{ division_id: task.division_id }}
                      placeholder={t`No PIC`}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
          )}
          {canSetReviewers ? (
            <form.Field name="reviewers">
              {(field) => (
                <FormField choice field={field} label={t`Reviewer`}>
                  {(control) => (
                    <PeoplePicker
                      multiple
                      control={control}
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next.slice(0, REVIEWER_MAX))}
                      onBlur={field.handleBlur}
                      placeholder={defaultReviewers ? t`Default: ${defaultReviewers}` : t`Default`}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
          ) : null}
          {reviewerOnly ? null : (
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
          )}
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          <SubmitButton form={form} pendingLabel={t`Saving…`}>
            {assigning && !reviewerOnly ? t`Assign task` : t`Save`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
