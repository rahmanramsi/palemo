import { useLingui as useLinguiRuntime } from "@lingui/react";
import { useLingui } from "@lingui/react/macro";
import { useForm, useStore } from "@tanstack/react-form";

import { Button } from "@/components/ui/button";
import { slotLabel } from "@/features/collaboration/snooze/labels";
import {
  currentTime,
  defaultSnoozeDate,
  pickedUntil,
  SNOOZE_DEFAULT_TIME,
  snoozeDateLimits,
  snoozeTimeSlots,
} from "@/features/collaboration/snooze/snooze-model";
import { useSnoozeActions } from "@/features/collaboration/snooze/use-snooze-actions";
import { ApiForm } from "@/shared/forms/api-form";
import { FormErrorAlert } from "@/shared/forms/form-error-alert";
import { FormField } from "@/shared/forms/form-field";
import { SearchableSelectControl } from "@/shared/forms/select-field";
import { SubmitButton } from "@/shared/forms/submit-button";
import { apiFormOptions, useApiFormErrors } from "@/shared/forms/use-api-form-errors";
import { useFormat } from "@/shared/lib/format";
import { OverlayBody, OverlayFooter } from "@/shared/overlays/overlay-layout";
import { ResponsiveDialog } from "@/shared/overlays/responsive-dialog";
import { DateField } from "@/shared/pickers/date-field";

type SnoozeDateValues = { date: string; time: string };

export function SnoozeDateDialog({
  taskId,
  openedAt,
  open,
  onClose,
}: {
  taskId: string | null;
  openedAt: number;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useLingui();
  return (
    <ResponsiveDialog open={open} onClose={onClose} title={t`Snooze until`}>
      <SnoozeDateForm key={openedAt} taskId={taskId} openedAt={openedAt} onClose={onClose} />
    </ResponsiveDialog>
  );
}

function SnoozeDateForm({
  taskId,
  openedAt,
  onClose,
}: {
  taskId: string | null;
  openedAt: number;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const { i18n } = useLinguiRuntime();
  const format = useFormat();
  const errors = useApiFormErrors();
  const actions = useSnoozeActions();
  const limits = snoozeDateLimits(openedAt, format.timeZone);
  const form = useForm({
    ...apiFormOptions,
    defaultValues: {
      date: defaultSnoozeDate(openedAt, format.timeZone),
      time: SNOOZE_DEFAULT_TIME,
    } satisfies SnoozeDateValues,
    onSubmitInvalid: errors.focusFirstInvalid,
    onSubmit: async ({ value }) => {
      errors.clear();
      const picked = pickedUntil(value.date, value.time, currentTime(), format.timeZone);
      if (!taskId || !picked.ok) return;
      try {
        await actions.snoozeAsync(taskId, { until: picked.until });
        onClose();
      } catch (e) {
        errors.handleError(form, e, { until: "date" });
      }
    },
  });
  const values = useStore(form.store, (s) => s.values);
  const picked = pickedUntil(values.date, values.time, openedAt, format.timeZone);
  const timeOptions = snoozeTimeSlots.map((slot) => ({
    value: slot,
    label: slotLabel(i18n.locale, slot),
  }));
  const timeError = (time: string, date: string) => {
    const result = pickedUntil(date, time, currentTime(), format.timeZone);
    if (result.ok || result.reason === "incomplete") return undefined;
    return result.reason === "past" ? t`Pick a time after now` : t`Pick a time within a year`;
  };

  return (
    <>
      <ApiForm form={form} formRef={errors.formRef} className="contents">
        <OverlayBody>
          <FormErrorAlert error={errors.error} unmappedFieldErrors={errors.unmappedFieldErrors} />
          <div className="grid gap-4 sm:grid-cols-2">
            <form.Field
              name="date"
              validators={{ onSubmit: ({ value }) => (value ? undefined : t`Pick a date`) }}
            >
              {(field) => (
                <FormField choice required field={field} label={t`Date`}>
                  {(control) => (
                    <DateField
                      {...control}
                      min={limits.min}
                      max={limits.max}
                      value={field.state.value}
                      onValueChange={field.handleChange}
                      onBlur={field.handleBlur}
                      className="sm:w-full"
                    />
                  )}
                </FormField>
              )}
            </form.Field>
            <form.Field
              name="time"
              validators={{
                onChangeListenTo: ["date"],
                onChange: ({ value, fieldApi }) =>
                  timeError(value, fieldApi.form.getFieldValue("date")),
                onSubmit: ({ value, fieldApi }) =>
                  timeError(value, fieldApi.form.getFieldValue("date")),
              }}
            >
              {(field) => (
                <FormField choice required field={field} label={t`Time`}>
                  {(control) => (
                    <SearchableSelectControl
                      {...control}
                      numeric
                      value={field.state.value}
                      options={timeOptions}
                      onValueChange={(next) => field.handleChange(next ?? "")}
                      onBlur={field.handleBlur}
                    />
                  )}
                </FormField>
              )}
            </form.Field>
          </div>
        </OverlayBody>
        <OverlayFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t`Cancel`}
          </Button>
          <SubmitButton form={form} pendingLabel={t`Saving…`}>
            {picked.ok ? t`Snooze · ${format.dateTime(picked.until)}` : t`Snooze`}
          </SubmitButton>
        </OverlayFooter>
      </ApiForm>
    </>
  );
}
