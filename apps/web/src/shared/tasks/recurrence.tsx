import type { MessageDescriptor } from "@lingui/core";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useStore, type AnyFieldApi } from "@tanstack/react-form";

import type { RecurrenceFrequency } from "@/api/generated/model/recurrenceFrequency";
import {
  ISO_WEEKDAYS,
  weekdayName,
  type RecurrenceRule,
  type RepeatChoice,
} from "@/shared/tasks/recurrence-rule";
import { Button } from "@/components/ui/button";
import { HelpPopover } from "@/shared/display/help-popover";
import { CheckboxField } from "@/shared/forms/checkbox-field";
import { FormField } from "@/shared/forms/form-field";
import { SelectControl, type SelectOption } from "@/shared/forms/select-field";
import { DateField } from "@/shared/pickers/date-field";

export const DUE_OFFSET_MAX = 7;

export function useRecurrenceText() {
  const { t, i18n } = useLingui();
  return (rule: RecurrenceRule, active = true) => {
    const skip = rule.non_working_day_rule === "next_working_day";
    let text = t`Daily`;
    if (rule.frequency === "weekly") {
      const days = [...rule.weekdays]
        .sort((a, b) => a - b)
        .map((d) => weekdayName(i18n.locale, d))
        .join(", ");
      text = t`Weekly, ${days}`;
    } else if (rule.frequency === "monthly") {
      const day = rule.month_day ?? 1;
      text = t`Monthly, day ${day}`;
    }
    const detail = active ? (skip ? t`Weekdays` : null) : t`Ended`;
    return detail ? `${text} · ${detail}` : text;
  };
}

export function useRepeatOptions(): SelectOption<RepeatChoice>[] {
  const { t } = useLingui();
  return [
    { value: "none", label: t`Does not repeat` },
    { value: "daily", label: t`Daily` },
    { value: "weekly", label: t`Weekly` },
    { value: "monthly", label: t`Monthly` },
  ];
}

export function useDueOffsetOptions(): SelectOption[] {
  const { t } = useLingui();
  return Array.from({ length: DUE_OFFSET_MAX + 1 }, (_, n) => ({
    value: String(n),
    label: n === 0 ? t`Same day` : plural(n, { one: "# day later", other: "# days later" }),
  }));
}

export function RepeatField({
  field,
  options,
}: {
  field: AnyFieldApi;
  options: SelectOption<RecurrenceFrequency | "none">[];
}) {
  const { t } = useLingui();
  return (
    <FormField choice field={field} label={t`Repeat`}>
      {(control) => (
        <SelectControl
          {...control}
          value={field.state.value as string}
          options={options}
          onValueChange={(v) => field.handleChange(v ?? "none")}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function WeekdaysField({ field }: { field: AnyFieldApi }) {
  const { t, i18n } = useLingui();
  const value = useStore(field.store, (s) => s.value as number[]);
  const toggle = (day: number) => {
    const next = value.includes(day) ? value.filter((d) => d !== day) : [...value, day];
    field.handleChange(next.sort((a, b) => a - b));
  };
  return (
    <FormField choice field={field} label={t`Days`} required>
      {(control) => (
        <div
          role="group"
          aria-label={t`Days`}
          aria-describedby={control["aria-describedby"]}
          aria-invalid={control["aria-invalid"]}
          id={control.id}
          className="grid grid-cols-7 gap-1"
        >
          {ISO_WEEKDAYS.map((day) => {
            const pressed = value.includes(day);
            return (
              <Button
                key={day}
                type="button"
                size="sm"
                variant={pressed ? "default" : "outline"}
                aria-pressed={pressed}
                aria-label={weekdayName(i18n.locale, day, "long")}
                className="min-w-0 px-0 pointer-coarse:h-11"
                onClick={() => toggle(day)}
                onBlur={field.handleBlur}
              >
                {weekdayName(i18n.locale, day).slice(0, 3)}
              </Button>
            );
          })}
        </div>
      )}
    </FormField>
  );
}

export function MonthDayField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const options = Array.from({ length: 31 }, (_, i) => ({
    value: String(i + 1),
    label: String(i + 1),
  }));
  const label = t`Day of month`;
  return (
    <FormField
      choice
      field={field}
      required
      label={
        <>
          {label}
          <HelpPopover
            label={label}
          >{t`Days 29–31 fall on the last day of shorter months`}</HelpPopover>
        </>
      }
    >
      {(control) => (
        <SelectControl
          {...control}
          numeric
          value={field.state.value as string}
          options={options}
          onValueChange={(v) => field.handleChange(v ?? "")}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function SkipWeekendsField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  return (
    <CheckboxField
      field={field}
      label={t`Skip Saturday and Sunday`}
      help={t`Moves to the next Monday`}
    />
  );
}

export function RuleDateField({
  field,
  label,
  required = false,
  min,
  minError,
  className,
}: {
  field: AnyFieldApi;
  label: string;
  required?: boolean;
  min?: string | undefined;
  minError?: MessageDescriptor | undefined;
  className?: string | undefined;
}) {
  return (
    <FormField choice field={field} label={label} required={required}>
      {(control) => (
        <DateField
          {...control}
          className={className}
          enterKeyHint="done"
          {...(min ? { min, minError } : {})}
          value={field.state.value as string}
          onValueChange={field.handleChange}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export function DueOffsetField({ field }: { field: AnyFieldApi }) {
  const { t } = useLingui();
  const options = useDueOffsetOptions();
  return (
    <FormField choice field={field} label={t`Due`}>
      {(control) => (
        <SelectControl
          {...control}
          value={field.state.value as string}
          options={options}
          onValueChange={(v) => field.handleChange(v ?? "0")}
          onBlur={field.handleBlur}
        />
      )}
    </FormField>
  );
}

export const recurrenceFieldMap: Record<string, string> = {
  non_working_day_rule: "skip_weekends",
  due_offset_days: "due_offset_days",
};
