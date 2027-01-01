import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";
import { useEffect, useState } from "react";

import { useGetRecurringSeries } from "@/api/generated/endpoints/tasks/tasks";
import type { RecurringSeries } from "@/api/generated/model/recurringSeries";
import type { RecurringSeriesEndReason } from "@/api/generated/model/recurringSeriesEndReason";
import type { UserSummary } from "@/api/generated/model/userSummary";
import { useSession } from "@/app/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast-manager";
import { selfUnlessListed } from "@/features/tasks/edit-model";
import {
  useEndRecurringSeries,
  useUpdateRecurringSeries,
} from "@/features/tasks/recurring/mutations";
import { ErrorState } from "@/shared/async/error-state";
import { LoadingStatus } from "@/shared/async/skeletons";
import { DetailFacts, type DetailFactEntry } from "@/shared/detail/detail-page";
import { PicAvatars } from "@/shared/display/pic-avatars";
import { taskPriorityLabels } from "@/shared/display/task-priority";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { endBeforeStart } from "@/shared/forms/date-order";
import { FormField } from "@/shared/forms/form-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import {
  apiFormOptions,
  useApiFormErrors,
  useUnsavedChanges,
} from "@/shared/forms/use-api-form-errors";
import { useFormat } from "@/shared/lib/format";
import { ConfirmDialog } from "@/shared/overlays/confirm-dialog";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { PeoplePicker } from "@/shared/pickers/people-picker";
import { reviewerCandidates } from "@/shared/pickers/reviewer-candidates";
import {
  DueOffsetField,
  MonthDayField,
  recurrenceFieldMap,
  RepeatField,
  RuleDateField,
  SkipWeekendsField,
  useDueOffsetOptions,
  useRecurrenceText,
  useRepeatOptions,
  WeekdaysField,
} from "@/shared/tasks/recurrence";
import { ruleFromForm, type RepeatChoice } from "@/shared/tasks/recurrence-rule";
import { PIC_MAX, REVIEWER_MAX, TASK_TITLE_MAX } from "@/shared/tasks/schema";

type Close = (options?: { force?: boolean }) => void;

const leaveFailureToDialogErrorAlert = () => {};

function useEndReasonLabel() {
  const { t } = useLingui();
  return (reason: RecurringSeriesEndReason | null) => {
    switch (reason) {
      case "project_closed":
        return t`Project closed`;
      case "parent_removed":
        return t`KPI or project removed`;
      case "division_archived":
        return t`Division archived`;
      case "end_date":
        return t`End date passed`;
      default:
        return t`Stopped`;
    }
  };
}

function SeriesFacts({ series }: { series: RecurringSeries }) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const { me } = useSession();
  const format = useFormat();
  const ruleText = useRecurrenceText();
  const dueOptions = useDueOffsetOptions();
  const endReason = useEndReasonLabel();
  const active = series.ended_at === null;
  const facts: DetailFactEntry[] = [
    { label: t`Repeat`, value: ruleText(series) },
    {
      label: t`PIC`,
      value:
        series.assignees.length > 0 ? <PicAvatars people={series.assignees} withName /> : t`No PIC`,
    },
    active
      ? {
          label: t`Next`,
          value: series.next_occurrence_date ? (
            <span className="font-numeric tabular-nums">
              {format.date(series.next_occurrence_date)}
            </span>
          ) : (
            "—"
          ),
        }
      : { label: t`Ended`, value: endReason(series.end_reason) },
    {
      label: t`Due`,
      value: dueOptions.find((o) => o.value === String(series.due_offset_days))?.label ?? "—",
    },
    {
      label: t`Starts`,
      value: <span className="font-numeric tabular-nums">{format.date(series.start_date)}</span>,
    },
    {
      label: t`Ends`,
      value: series.end_date ? (
        <span className="font-numeric tabular-nums">{format.date(series.end_date)}</span>
      ) : (
        t`Never`
      ),
    },
    { label: t`Priority`, value: i18n._(taskPriorityLabels[series.priority]) },
    series.parent_name ? { label: t`KPI or project`, value: series.parent_name } : null,
  ];
  return <DetailFacts facts={facts} />;
}

function SeriesEditForm({
  series,
  onDone,
  onDirtyChange,
}: {
  series: RecurringSeries;
  onDone: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLingui();
  const { me } = useSession();
  const errors = useApiFormErrors();
  const update = useUpdateRecurringSeries();
  const repeatOptions = useRepeatOptions().filter((o) => o.value !== "none");
  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      title: series.title,
      assignees: series.assignees as UserSummary[],
      reviewers: series.reviewers as UserSummary[],
      frequency: series.frequency as RepeatChoice,
      weekdays: series.weekdays,
      month_day: series.month_day ? String(series.month_day) : "",
      skip_weekends: series.non_working_day_rule === "next_working_day",
      end_date: series.end_date ?? "",
      due_offset_days: String(series.due_offset_days),
    },
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const rule = ruleFromForm(value);
      if (!rule) return;
      const data = {
        title: value.title.trim(),
        assignee_ids: value.assignees.map((p) => p.id),
        reviewer_ids: value.reviewers.map((p) => p.id),
        ...rule,
        end_date: value.end_date || null,
        due_offset_days: Number(value.due_offset_days) || 0,
      };
      try {
        await update(series, data);
        toast.add({ type: "success", title: t`Recurring series saved` });
        onDone();
      } catch (e) {
        errors.handleError(form, e, {
          assignee_ids: "assignees",
          reviewer_ids: "reviewers",
          ...recurrenceFieldMap,
        });
      }
    },
  });
  const dirty = useUnsavedChanges(form, errors);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  const frequency = useStore(form.store, (s) => s.values.frequency);
  const picIds = useStore(form.store, (s) => s.values.assignees).map((p) => p.id);
  return (
    <ApiForm form={form} formRef={errors.formRef} className="contents">
      <OverlayBody>
        <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
        <form.Field
          name="title"
          validators={{
            onChange: ({ value }) => (value.trim() === "" ? t`Enter a title` : undefined),
          }}
        >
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
        <form.Field name="assignees">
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
                  filters={{ division_id: series.division_id }}
                />
              )}
            </FormField>
          )}
        </form.Field>
        <form.Field name="reviewers">
          {(field) => (
            <FormField choice field={field} label={t`Reviewer`}>
              {(control) => (
                <PeoplePicker
                  multiple
                  control={control}
                  value={field.state.value}
                  onValueChange={(next) => field.handleChange(next.slice(0, REVIEWER_MAX))}
                  filters={reviewerCandidates(series.division_id)}
                  hidden={[...picIds, ...selfUnlessListed(me?.user.id, series.reviewers)]}
                  onBlur={field.handleBlur}
                  placeholder={t`Default`}
                />
              )}
            </FormField>
          )}
        </form.Field>
        <form.Field name="frequency">
          {(field) => <RepeatField field={field} options={repeatOptions} />}
        </form.Field>
        {frequency === "weekly" ? (
          <form.Field
            name="weekdays"
            validators={{
              onChange: ({ value }) =>
                value.length === 0 ? t`Choose at least one day` : undefined,
            }}
          >
            {(field) => <WeekdaysField field={field} />}
          </form.Field>
        ) : null}
        {frequency === "monthly" ? (
          <form.Field
            name="month_day"
            validators={{ onChange: ({ value }) => (value === "" ? t`Choose a day` : undefined) }}
          >
            {(field) => <MonthDayField field={field} />}
          </form.Field>
        ) : null}
        <form.Field name="skip_weekends">
          {(field) => <SkipWeekendsField field={field} />}
        </form.Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <form.Field name="end_date">
            {(field) => (
              <RuleDateField
                field={field}
                label={t`Ends`}
                min={series.start_date}
                minError={endBeforeStart}
              />
            )}
          </form.Field>
          <form.Field name="due_offset_days">
            {(field) => <DueOffsetField field={field} />}
          </form.Field>
        </div>
      </OverlayBody>
      <OverlayFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          {t`Cancel`}
        </Button>
        <SubmitButton form={form} pendingLabel={t`Saving…`}>
          {t`Save`}
        </SubmitButton>
      </OverlayFooter>
    </ApiForm>
  );
}

function StopSeriesDialog({
  series,
  open,
  onOpenChange,
}: {
  series: RecurringSeries;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useLingui();
  const { end, isPending, error, reset } = useEndRecurringSeries();
  const title = series.title;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
      title={t`Stop “${title}”?`}
      description={t`Created tasks don’t change`}
      confirmLabel={t`Stop series`}
      destructive
      pending={isPending}
      onConfirm={() => {
        end(series.id)
          .then(() => {
            onOpenChange(false);
            toast.add({ type: "success", title: t`Series “${title}” stopped` });
          })
          .catch(leaveFailureToDialogErrorAlert);
      }}
    >
      {error ? <FormErrorAlert error={error} /> : null}
    </ConfirmDialog>
  );
}

function SeriesView({ series, onEdit }: { series: RecurringSeries; onEdit: () => void }) {
  const { t } = useLingui();
  const [stopping, setStopping] = useState(false);
  const manageable = series.can_manage && series.ended_at === null;
  return (
    <>
      <OverlayBody>
        <SeriesFacts series={series} />
      </OverlayBody>
      {manageable ? (
        <OverlayFooter>
          <Button type="button" variant="destructive" onClick={() => setStopping(true)}>
            {t`Stop series`}
          </Button>
          <Button type="button" onClick={onEdit}>
            {t`Edit`}
          </Button>
        </OverlayFooter>
      ) : null}
      {manageable ? (
        <StopSeriesDialog series={series} open={stopping} onOpenChange={setStopping} />
      ) : null}
    </>
  );
}

export default function RecurringSeriesDialog({
  seriesId,
  open,
  onClose,
}: {
  seriesId: string | null;
  open: boolean;
  onClose: Close;
}) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const query = useGetRecurringSeries(seriesId ?? "", { query: { enabled: Boolean(seriesId) } });
  const series = query.data;
  return (
    <ResponsiveDialog
      open={open}
      onClose={onClose}
      onClosed={() => {
        setEditing(false);
        setDirty(false);
      }}
      title={series?.title ?? t`Recurring series`}
      dirty={editing && dirty}
      className="sm:max-w-xl"
    >
      {series ? (
        editing ? (
          <SeriesEditForm
            key={series.version}
            series={series}
            onDone={() => {
              setEditing(false);
              setDirty(false);
            }}
            onDirtyChange={setDirty}
          />
        ) : (
          <SeriesView series={series} onEdit={() => setEditing(true)} />
        )
      ) : (
        <OverlayBody>
          {query.isError ? (
            <ErrorState
              error={query.error}
              title={t`Series couldn’t be loaded`}
              onRetry={() => void query.refetch()}
            />
          ) : (
            <LoadingStatus />
          )}
        </OverlayBody>
      )}
    </ResponsiveDialog>
  );
}
