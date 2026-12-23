import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, type RefObject } from "react";

import type { TaskPriority } from "@/api/generated/model/taskPriority";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { ApiForm } from "@/shared/forms/api-form";
import { DateField } from "@/shared/pickers/date-field";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { RequiredNote } from "@/shared/forms/required";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { defaultDivisionId, divisionsWhere, useDivisionLookup } from "@/shared/lookups/divisions";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { skipNextDiscardGuard } from "@/shared/overlays/use-overlay-param";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { reviewerCandidates, reviewersOfAnyDivision } from "@/shared/pickers/reviewer-candidates";
import { DivisionField, ParentSummary } from "@/shared/tasks/create-task-fields";
import { useCreateRecurringSeries, useCreateTask } from "@/shared/tasks/mutations";
import {
  DueOffsetField,
  MonthDayField,
  recurrenceFieldMap,
  RepeatField,
  RuleDateField,
  SkipWeekendsField,
  useRepeatOptions,
  WeekdaysField,
} from "@/shared/tasks/recurrence";
import {
  dayOfMonth,
  isoWeekdayOf,
  ruleFromForm,
  type RepeatChoice,
} from "@/shared/tasks/recurrence-rule";
import { ReviewRequiredField } from "@/shared/tasks/review-required-field";
import {
  PIC_MAX,
  REVIEWER_MAX,
  TASK_TITLE_MAX,
  taskCreateFormSchema,
  textOrNull,
} from "@/shared/tasks/schema";
import type { TaskParent } from "@/shared/tasks/task-parent";

type Close = (options?: { force?: boolean }) => void;

function maySetReviewers(
  assignees: readonly UserSummary[],
  frequency: RepeatChoice,
  userId: string | undefined,
) {
  return frequency === "none" || !assignees.some((p) => p.id === userId);
}

export default function CreateTaskDialog({
  parent,
  open,
  onClose,
  finalFocus,
}: {
  parent: TaskParent;
  open: boolean;
  onClose: Close;
  finalFocus?: RefObject<HTMLElement | null>;
}) {
  const { t } = useLingui();
  const { me } = useSession();
  const errors = useApiFormErrors();
  const submit = useCreateTask();
  const submitSeries = useCreateRecurringSeries();
  const repeatOptions = useRepeatOptions();
  const timeZone = useOrgTimeZone();
  const divisions = useDivisionLookup();
  const standalone = parent.kind === "standalone";
  const navigate = useNavigate();

  const divisionsAllowingTaskCreation =
    standalone && divisions.data ? divisionsWhere(divisions.data.options, "can_create_task") : [];
  const ownDivisionIds = me?.memberships.map((m) => m.division_id) ?? [];
  const divisionsWhereSelfIsAssignable = new Set(ownDivisionIds);
  const fallbackDivision = !standalone
    ? parent.divisionId
    : defaultDivisionId(divisionsAllowingTaskCreation, me?.active_division_id, parent.divisionId);

  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      title: "",
      description: "",
      division_id: "",
      priority: "normal" as TaskPriority,
      assignees: [] as UserSummary[],
      reviewers: [] as UserSummary[],
      start_date: "",
      due_date: "",
      review_required: false,
      frequency: "none" as RepeatChoice,
      weekdays: [] as number[],
      month_day: "",
      skip_weekends: false,
      end_date: "",
      due_offset_days: "0",
    },
    validators: { onChange: taskCreateFormSchema(standalone && !fallbackDivision) },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const bodyBuiltOutsideTryForReactCompiler = {
        division_id: value.division_id || fallbackDivision,
        ...(parent.kind === "kpi" ? { kpi_id: parent.id } : {}),
        ...(parent.kind === "project" ? { project_id: parent.id } : {}),
        title: value.title.trim(),
        description: textOrNull(value.description),
        priority: value.priority,
        assignee_ids: value.assignees.map((p) => p.id),
        ...(value.reviewers.length > 0 &&
        maySetReviewers(value.assignees, value.frequency, me?.user.id)
          ? { reviewer_ids: value.reviewers.map((p) => p.id) }
          : {}),
        start_date: value.start_date || null,
        due_date: value.due_date || null,
        ...(value.review_required ? { review_required: true } : {}),
      };
      const assignedToCreator =
        Boolean(me) && bodyBuiltOutsideTryForReactCompiler.assignee_ids.includes(me?.user.id ?? "");
      const rule = ruleFromForm(value);
      try {
        if (rule) {
          const { due_date: _unusedDueDate, ...base } = bodyBuiltOutsideTryForReactCompiler;
          const series = await submitSeries({
            ...base,
            ...rule,
            start_date: value.start_date || todayInZone(timeZone),
            end_date: value.end_date || null,
            due_offset_days: Number(value.due_offset_days) || 0,
          });
          const taskId = series.latest_task_id;
          toast.add({
            type: "success",
            title: t`Recurring task created`,
            ...(taskId
              ? {
                  timeout: 8000,
                  actionProps: {
                    children: t`Open task`,
                    onClick: () => void navigate({ to: "/tasks/$taskId", params: { taskId } }),
                  },
                }
              : {}),
          });
          onClose({ force: true });
          return;
        }
        const task = await submit(bodyBuiltOutsideTryForReactCompiler);
        const title = task.title;
        if (standalone && !assignedToCreator) {
          toast.add({ type: "success", title: t`Task “${title}” created` });
          skipNextDiscardGuard();
          void navigate({ to: "/tasks/$taskId", params: { taskId: task.id }, replace: true });
          return;
        }
        toast.add({
          type: "success",
          title: t`Task “${title}” created`,
          ...(standalone
            ? {
                timeout: 8000,
                actionProps: {
                  children: t`Open task`,
                  onClick: () =>
                    void navigate({ to: "/tasks/$taskId", params: { taskId: task.id } }),
                },
              }
            : {}),
        });
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e, {
          assignee_id: "assignees",
          assignee_ids: "assignees",
          reviewer_ids: "reviewers",
          ...recurrenceFieldMap,
        });
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const pickedDivision = useStore(form.store, (s) => s.values.division_id);
  const division = pickedDivision || fallbackDivision;
  const divisionName = !standalone ? divisions.data?.byId.get(parent.divisionId)?.name : undefined;
  const assigneeDivisionName = division ? divisions.data?.byId.get(division)?.name : undefined;

  const selfAssignableInDivision =
    Boolean(division) && divisionsWhereSelfIsAssignable.has(division);
  useEffect(() => {
    if (!standalone || !open) return;
    const current = form.getFieldValue("assignees");
    if (!form.getFieldMeta("assignees")?.isDirty) {
      const next: UserSummary[] =
        selfAssignableInDivision && me
          ? [
              {
                id: me.user.id,
                name: me.user.name,
                division_ids: me.memberships.map((m) => m.division_id),
              },
            ]
          : [];
      if (current.map((p) => p.id).join() !== next.map((p) => p.id).join())
        form.setFieldValue("assignees", next, { dontUpdateMeta: true });
    } else if (division) {
      const kept = current.filter((p) => (p.division_ids ?? []).includes(division));
      if (kept.length !== current.length) form.setFieldValue("assignees", kept);
    }
  }, [standalone, open, division, selfAssignableInDivision, me, form]);
  const reviewersShown = useStore(form.store, (s) =>
    maySetReviewers(s.values.assignees, s.values.frequency, me?.user.id),
  );
  const picIds = useStore(form.store, (s) => s.values.assignees).map((p) => p.id);
  const frequency = useStore(form.store, (s) => s.values.frequency);
  const ruleStart = useStore(form.store, (s) => s.values.start_date);
  const today = todayInZone(timeZone);
  const onRepeatChange = (next: RepeatChoice) => {
    const start = form.getFieldValue("start_date") || today;
    if (next === "none") {
      form.setFieldValue("start_date", "");
    } else if (!form.getFieldValue("start_date")) {
      form.setFieldValue("start_date", start);
    }
    if (next === "weekly" && form.getFieldValue("weekdays").length === 0)
      form.setFieldValue("weekdays", [isoWeekdayOf(start)]);
    if (next === "monthly" && !form.getFieldValue("month_day"))
      form.setFieldValue("month_day", String(dayOfMonth(start)));
  };
  const divisionsLoading = standalone && divisions.isPending;
  const noDivision =
    standalone && divisions.isSuccess && divisionsAllowingTaskCreation.length === 0;

  let divisionField = null;
  if (standalone) {
    if (divisions.error) {
      divisionField = (
        <ErrorState error={divisions.error} onRetry={() => void divisions.refetch()} />
      );
    } else if (divisionsLoading) {
      divisionField = <SkeletonBlock className="h-14 rounded-lg" />;
    } else {
      divisionField = (
        <form.Field
          name="division_id"
          listeners={{
            onChange: () =>
              form.setFieldValue(
                "reviewers",
                reviewersOfAnyDivision(form.getFieldValue("reviewers")),
              ),
          }}
        >
          {(field) => (
            <DivisionField
              field={field}
              options={divisionsAllowingTaskCreation}
              fallback={fallbackDivision}
            />
          )}
        </form.Field>
      );
    }
  }

  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      onClosed={() => {
        form.reset();
        errors.clear();
      }}
      title={t`Create task`}
      dirty={dirty}
      {...(finalFocus ? { finalFocus } : {})}
      className="sm:max-w-xl"
    >
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <ParentSummary target={parent} divisionName={divisionName} />
          <RequiredNote />
          <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
          <form.Field name="title">
            {(field) => (
              <FormField field={field} label={t`Title`} required>
                {(control) => (
                  <Input
                    {...control}
                    autoComplete="off"
                    dir="auto"
                    maxLength={TASK_TITLE_MAX}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          {divisionField}
          <form.Field name="assignees">
            {(field) => (
              <FormField
                choice
                field={field}
                label={t`PIC`}
                description={
                  assigneeDivisionName
                    ? t`Members of ${assigneeDivisionName} only`
                    : t`Division members only`
                }
              >
                {(control) => (
                  <PeoplePicker
                    multiple
                    control={control}
                    value={field.state.value}
                    onValueChange={(next) => field.handleChange(next.slice(0, PIC_MAX))}
                    onBlur={field.handleBlur}
                    placeholder={t`No PIC`}
                    {...(division ? { filters: { division_id: division } } : {})}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          {reviewersShown ? (
            <form.Field name="reviewers">
              {(field) => (
                <FormField choice field={field} label={t`Reviewer`}>
                  {(control) => (
                    <PeoplePicker
                      multiple
                      control={control}
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next.slice(0, REVIEWER_MAX))}
                      disabled={!division}
                      {...(division ? { filters: reviewerCandidates(division) } : {})}
                      hidden={me ? [...picIds, me.user.id] : picIds}
                      onBlur={field.handleBlur}
                      placeholder={t`Default`}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
          ) : null}
          <form.Field name="review_required">
            {(field) => <ReviewRequiredField field={field} />}
          </form.Field>
          <form.Field
            name="frequency"
            listeners={{ onChange: ({ value }) => onRepeatChange(value) }}
          >
            {(field) => <RepeatField field={field} options={repeatOptions} />}
          </form.Field>
          {frequency === "none" ? (
            <form.Field name="due_date">
              {(field) => (
                <FormField choice field={field} label={t`Due date`}>
                  {(control) => (
                    <DateField
                      {...control}
                      enterKeyHint="done"
                      value={field.state.value}
                      onValueChange={field.handleChange}
                      onBlur={field.handleBlur}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
          ) : (
            <>
              {frequency === "weekly" ? (
                <form.Field name="weekdays">
                  {(field) => <WeekdaysField field={field} />}
                </form.Field>
              ) : null}
              {frequency === "monthly" ? (
                <form.Field name="month_day">
                  {(field) => <MonthDayField field={field} />}
                </form.Field>
              ) : null}
              <form.Field name="skip_weekends">
                {(field) => <SkipWeekendsField field={field} />}
              </form.Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <form.Field name="start_date">
                  {(field) => (
                    <RuleDateField field={field} label={t`Starts`} required min={today} />
                  )}
                </form.Field>
                <form.Field name="end_date">
                  {(field) => (
                    <RuleDateField field={field} label={t`Ends`} min={ruleStart || today} />
                  )}
                </form.Field>
              </div>
              <form.Field name="due_offset_days">
                {(field) => <DueOffsetField field={field} />}
              </form.Field>
            </>
          )}
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={() => onClose()}>
            {t`Cancel`}
          </Button>
          {noDivision ? null : (
            <SubmitButton form={form} pendingLabel={t`Creating…`}>
              {t`Create task`}
            </SubmitButton>
          )}
        </OverlayFooter>
      </ApiForm>
    </ResponsiveDialog>
  );
}
