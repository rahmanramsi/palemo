import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, type RefObject } from "react";

import type { TaskPriority } from "@/api/generated/model/taskPriority";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { MarkdownEditor } from "@/shared/editor/markdown-editor";
import { ErrorState } from "@/shared/async/error-state";
import { SkeletonBlock } from "@/shared/async/skeletons";
import { TaskPriorityIcon } from "@/shared/display/task-priority-icon";
import { taskPriorityLabels, taskPriorityOptions } from "@/shared/display/task-priority";
import { ApiForm } from "@/shared/forms/api-form";
import { DateField } from "@/shared/pickers/date-field";
import { todayInZone, useOrgTimeZone } from "@/shared/lib/org-date";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { endBeforeStart } from "@/shared/forms/date-order";
import { FormField } from "@/shared/forms/form-field";
import { isNearLimit, LengthCounter } from "@/shared/forms/length-counter";
import { SelectControl } from "@/shared/forms/select-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { cn } from "@/shared/lib/utils";
import { defaultDivisionId, divisionsWhere, useDivisionLookup } from "@/shared/lookups/divisions";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { reviewerCandidates, reviewersOfAnyDivision } from "@/shared/pickers/reviewer-candidates";
import {
  DivisionField,
  KpiOrProjectField,
  LinkedParentField,
} from "@/shared/tasks/create-task-fields";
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
  TASK_DESCRIPTION_MAX,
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
  dueDate = "",
  initialTitle = "",
}: {
  parent: TaskParent;
  open: boolean;
  onClose: Close;
  finalFocus?: RefObject<HTMLElement | null>;
  dueDate?: string | undefined;
  initialTitle?: string;
}) {
  const { t, i18n } = useLingui();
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
      title: initialTitle,
      description: "",
      division_id: "",
      part: { kind: "standalone" } as TaskParent,
      priority: "normal" as TaskPriority,
      assignees: [] as UserSummary[],
      reviewers: [] as UserSummary[],
      start_date: "",
      due_date: dueDate,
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
      const part = standalone ? value.part : parent;
      const bodyBuiltOutsideTryForReactCompiler = {
        division_id: value.division_id || fallbackDivision,
        ...(part.kind === "kpi" ? { kpi_id: part.id } : {}),
        ...(part.kind === "project" ? { project_id: part.id } : {}),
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
        toast.add({
          type: "success",
          title: t`Task “${title}” created`,
          timeout: 8000,
          actionProps: {
            children: t`Open task`,
            onClick: () => void navigate({ to: "/tasks/$taskId", params: { taskId: task.id } }),
          },
        });
        onClose({ force: true });
      } catch (e) {
        errors.handleError(form, e, {
          assignee_id: "assignees",
          assignee_ids: "assignees",
          reviewer_ids: "reviewers",
          project_id: "part",
          kpi_id: "part",
          ...recurrenceFieldMap,
        });
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  const pickedDivision = useStore(form.store, (s) => s.values.division_id);
  const division = pickedDivision || fallbackDivision;
  const divisionName = !standalone ? divisions.data?.byId.get(parent.divisionId)?.name : undefined;
  const choosesDivision = divisionsAllowingTaskCreation.length !== 1;
  const otherDivisionName =
    standalone && !choosesDivision && division !== me?.active_division_id
      ? divisions.data?.byId.get(division)?.name
      : undefined;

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
  const repeats = frequency !== "none";
  const repeatRulesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!repeats) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    repeatRulesRef.current?.scrollIntoView({
      block: "nearest",
      behavior: still ? "instant" : "smooth",
    });
  }, [repeats]);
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
  if (standalone && (choosesDivision || divisions.error)) {
    if (divisions.error) {
      divisionField = (
        <ErrorState error={divisions.error} onRetry={() => void divisions.refetch()} />
      );
    } else if (divisionsLoading) {
      divisionField =
        ownDivisionIds.length > 1 ? <SkeletonBlock className="h-16 rounded-lg" /> : null;
    } else {
      divisionField = (
        <form.Field
          name="division_id"
          listeners={{
            onChange: () => {
              form.setFieldValue(
                "reviewers",
                reviewersOfAnyDivision(form.getFieldValue("reviewers")),
              );
              form.setFieldValue("part", { kind: "standalone" });
            },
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
      description={otherDivisionName}
      dirty={dirty}
      {...(finalFocus ? { finalFocus } : {})}
      className="sm:max-w-2xl"
    >
      <ApiForm
        form={form}
        formRef={errors.formRef}
        className="contents"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.nativeEvent.isComposing) return;
          e.preventDefault();
          void form.handleSubmit();
        }}
      >
        <OverlayBody className="gap-2">
          <form.Field name="title">
            {(field) => (
              <FormField field={field} label={t`Title`} required className="mb-2">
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
          <div className={cn("grid gap-x-4 gap-y-2", divisionField && "sm:grid-cols-2")}>
            {divisionField}
            {standalone ? (
              <form.Field name="part">
                {(field) => <KpiOrProjectField field={field} divisionId={division} />}
              </form.Field>
            ) : (
              <LinkedParentField target={parent} divisionName={divisionName} />
            )}
          </div>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <form.Field
              name="assignees"
              listeners={{
                onChange: ({ value: pics }) =>
                  form.setFieldValue(
                    "reviewers",
                    form
                      .getFieldValue("reviewers")
                      .filter((reviewer) => !pics.some((pic) => pic.id === reviewer.id)),
                  ),
              }}
            >
              {(field) => (
                <FormField choice field={field} label={t`PIC`}>
                  {(control) => (
                    <PeoplePicker
                      multiple
                      control={control}
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next.slice(0, PIC_MAX))}
                      onBlur={field.handleBlur}
                      placeholder={t`No PIC`}
                      showOpenTasks
                      {...(division ? { filters: { division_id: division } } : {})}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
            {repeats ? (
              <form.Field name="due_offset_days">
                {(field) => <DueOffsetField field={field} />}
              </form.Field>
            ) : (
              <form.Field name="due_date">
                {(field) => (
                  <FormField choice field={field} label={t`Due date`}>
                    {(control) => (
                      <DateField
                        {...control}
                        className="sm:w-full"
                        enterKeyHint="done"
                        value={field.state.value}
                        onValueChange={field.handleChange}
                        onBlur={field.handleBlur}
                      />
                    )}
                  </FormField>
                )}
              </form.Field>
            )}
          </div>
          <form.Field name="description">
            {(field) => (
              <FormField
                field={field}
                label={t`Description`}
                description={
                  isNearLimit(field.state.value.length, TASK_DESCRIPTION_MAX) ? (
                    <LengthCounter field={field} max={TASK_DESCRIPTION_MAX} />
                  ) : undefined
                }
              >
                {(control) => (
                  <MarkdownEditor
                    {...control}
                    variant="full"
                    size="sm"
                    maxLength={TASK_DESCRIPTION_MAX}
                    value={field.state.value}
                    onSubmit={() => void form.handleSubmit()}
                    onChange={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                )}
              </FormField>
            )}
          </form.Field>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <form.Field name="reviewers">
              {(field) => (
                <FormField choice field={field} label={t`Reviewer`}>
                  {(control) => (
                    <PeoplePicker
                      multiple
                      control={control}
                      value={reviewersShown ? field.state.value : []}
                      onValueChange={(next) => field.handleChange(next.slice(0, REVIEWER_MAX))}
                      disabled={!division || !reviewersShown}
                      {...(division ? { filters: reviewerCandidates(division) } : {})}
                      hidden={me ? [...picIds, me.user.id] : picIds}
                      onBlur={field.handleBlur}
                      placeholder={t`Default`}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
            <div className="flex min-h-9 items-center sm:mt-7 sm:self-start pointer-coarse:min-h-11">
              <form.Field
                name="review_required"
                listeners={{
                  onChange: ({ value: required }) => {
                    if (!required) form.setFieldValue("reviewers", []);
                  },
                }}
              >
                {(field) => <ReviewRequiredField field={field} />}
              </form.Field>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-4">
            <form.Field name="priority">
              {(field) => (
                <FormField choice field={field} label={t`Priority`}>
                  {(control) => (
                    <SelectControl<TaskPriority>
                      {...control}
                      value={field.state.value}
                      options={taskPriorityOptions.map((value) => ({
                        value,
                        label: i18n._(taskPriorityLabels[value]),
                        mark: <TaskPriorityIcon priority={value} />,
                      }))}
                      onValueChange={(value) => field.handleChange(value ?? "normal")}
                      onBlur={field.handleBlur}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
            <form.Field
              name="frequency"
              listeners={{ onChange: ({ value }) => onRepeatChange(value) }}
            >
              {(field) => <RepeatField field={field} options={repeatOptions} />}
            </form.Field>
          </div>
          {repeats ? (
            <div ref={repeatRulesRef} className="grid gap-3" data-task-repeat-rules="">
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
              <div className="grid grid-cols-2 gap-x-4">
                <form.Field name="start_date">
                  {(field) => (
                    <RuleDateField
                      className="sm:w-full"
                      field={field}
                      label={t`Starts`}
                      required
                      min={today}
                    />
                  )}
                </form.Field>
                <form.Field name="end_date">
                  {(field) => (
                    <RuleDateField
                      field={field}
                      label={t`Ends`}
                      className="sm:w-full"
                      min={ruleStart || today}
                      minError={ruleStart ? endBeforeStart : undefined}
                    />
                  )}
                </form.Field>
              </div>
              <form.Field name="skip_weekends">
                {(field) => <SkipWeekendsField field={field} />}
              </form.Field>
            </div>
          ) : null}
        </OverlayBody>
        <OverlayFooter>
          <div className="max-h-[40dvh] w-full basis-full! overflow-y-auto empty:hidden">
            <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
          </div>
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
